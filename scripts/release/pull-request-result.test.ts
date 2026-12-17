// @vitest-environment node
import { describe,it,expect,vi } from 'vitest';
import { recordName,testedRecord,verdict,pullRequestResult,lookupWarning } from './pull-request-result.mjs';
const T='a'.repeat(40), B='b'.repeat(40), H='c'.repeat(40), M='d'.repeat(40), repo='o/r';
const record=recordName(T,B);
const mainPull=(number=9,over:Record<string,unknown>={})=>({number,head:{ref:'feature'},base:{ref:'main',repo:{full_name:repo}},...over});
const run=(over:Record<string,unknown>={})=>({id:7,status:'completed',conclusion:'success',repository:repo,jobNames:['build',record],...over});

describe('the record a pull request run writes',()=>{
  it('names the tree and the base',()=>{
    expect(recordName(T,B)).toBe(`tested tree ${T} on ${B}`);
  });
  it('is written only for a pull request merge of the given head onto the given base',()=>{
    const good={event:'pull_request',tree:T,parents:[B,H],pullRequestHead:H,releaseBase:B};
    expect(testedRecord(good)).toEqual({tree:T,base:B});
    for (const over of [{event:'push'},{parents:[B]},{parents:[B,H,H]},{pullRequestHead:M},{releaseBase:M},{tree:''}])
      expect(testedRecord({...good,...over}),JSON.stringify(over)).toBeNull();
  });
});

describe('the verdict on a pull request\'s runs',()=>{
  const opts={repository:repo,record};
  it('passes on a completed successful run with the record',()=>{
    expect(verdict([run()],opts)).toBe('passed');
  });
  it('runs everything for a failed, cancelled, forked or other-base run, or none',()=>{
    expect(verdict([run({conclusion:'failure'})],opts)).toBe('run');
    expect(verdict([run({conclusion:'cancelled'})],opts)).toBe('run');
    expect(verdict([run({repository:'fork/r'})],opts)).toBe('run');
    expect(verdict([run({jobNames:['build',recordName(T,H)]})],opts)).toBe('run');
    expect(verdict([],opts)).toBe('run');
  });
  it('waits on an unfinished run with the record or with no record yet',()=>{
    expect(verdict([run({status:'in_progress',conclusion:null})],opts)).toBe('wait');
    expect(verdict([run({status:'in_progress',conclusion:null,jobNames:['release-scope']})],opts)).toBe('wait');
  });
  it('does not wait on an unfinished run whose record is for another base',()=>{
    expect(verdict([run({status:'in_progress',conclusion:null,jobNames:[recordName(T,H)]})],opts)).toBe('run');
  });
  it('passes when one run failed and another passed',()=>{
    expect(verdict([run({id:6,conclusion:'failure'}),run()],opts)).toBe('passed');
  });
  it('never takes a run whose head branch is in doubt, even a completed, successful one with the record',()=>{
    expect(verdict([run({doubt:'other_base'})],opts)).toBe('run');
  });
  it('never waits on an unfinished run whose head branch is in doubt',()=>{
    expect(verdict([run({status:'in_progress',conclusion:null,doubt:'other_base'})],opts)).toBe('run');
  });
});

describe('what main takes from a pull request',()=>{
  type Poll='in_progress'|'completed'|'fail'|'malformed';
  // The real response shape: `head_repository` is where the pull request's head lives, `repository` is always this one.
  // Every pull request ever opened from the run's head branch, and each one's events: by default one against main, never rebased.
  const fakeApi=({pulls=[] as unknown[],jobNames=[record],polls=['completed'] as Poll[],headRepository={full_name:repo} as {full_name:string}|null,
    forkJobNames=null as string[]|null,headBranch='feature' as string|null,branchPulls=[mainPull()] as unknown,
    events=(()=>[]) as (number:number,page:number)=>unknown,otherBranchRun=false as boolean|'unfinished'|'follows',laterRun=false,
    otherPulls=((look:number)=>[mainPull(11,{head:{ref:'other'},base:{ref:'side',repo:{full_name:repo}}})]) as (look:number)=>unknown,noHeadBranch=false}={})=>{
    let looks=0, pullLooks=0, otherLooks=0;
    return vi.fn(async(path:string)=>{
      if (path===`commits/${M}/pulls`) return pulls;
      if (path.startsWith('actions/workflows/ci.yml/runs?')) {
        const poll=polls[Math.min(looks++,polls.length-1)];
        if (poll==='fail') throw Error('github_request_failed:502');
        if (poll==='malformed') return {message:'Server Error'};
        const runs=[{id:42,status:poll,conclusion:poll==='completed'?'success':null,head_repository:headRepository,repository:{full_name:repo},head_branch:headBranch}];
        if (forkJobNames) runs.push({...runs[0],id:43,head_repository:{full_name:'fork/r'}});
        if (noHeadBranch) delete (runs[0] as Record<string,unknown>).head_branch;
        // Run 44 on branch `other`: completed and successful, unfinished, or following run 42's status ('follows').
        if (otherBranchRun) runs.push(otherBranchRun==='follows'?{...runs[0],id:44,head_branch:'other'}:{...runs[0],id:44,
          status:otherBranchRun==='unfinished'?'in_progress':'completed',conclusion:otherBranchRun==='unfinished'?null:'success',head_branch:'other'});
        // From the second poll on, a new run of the same head branch: completed, successful, holding the record.
        if (laterRun && looks>=2) runs.push({...runs[0],id:45,status:'completed',conclusion:'success'});
        return {workflow_runs:runs};
      }
      if (path.startsWith('actions/runs/42/jobs?')) return {jobs:jobNames.map(name=>({name,status:'completed',conclusion:'success'}))};
      if (forkJobNames && path.startsWith('actions/runs/43/jobs?')) return {jobs:forkJobNames.map(name=>({name}))};
      if (otherBranchRun && path.startsWith('actions/runs/44/jobs?')) return {jobs:[{name:record}]};
      if (laterRun && path.startsWith('actions/runs/45/jobs?')) return {jobs:[{name:record}]};
      if (path===`pulls?state=all&head=${encodeURIComponent(`o:${headBranch}`)}&per_page=100`) {
        const answer=typeof branchPulls==='function'?branchPulls(pullLooks++):branchPulls;
        if (answer instanceof Error) throw answer;
        return answer;
      }
      if (otherBranchRun && path==='pulls?state=all&head=o%3Aother&per_page=100') return otherPulls(otherLooks++);
      const eventsPath=path.match(/^issues\/(\d+)\/events\?per_page=100&page=(\d+)$/);
      if (eventsPath) return events(Number(eventsPath[1]),Number(eventsPath[2]));
      throw Error(`unexpected ${path}`);
    });
  };
  const base={repository:repo,sha:M,tree:T,base:B,sleep:async()=>{},now:()=>0};
  const runsRead=(api:ReturnType<typeof fakeApi>)=>api.mock.calls.filter(([path])=>path.startsWith('actions/workflows/')).length;
  const pathsRead=(api:ReturnType<typeof fakeApi>,prefix:string)=>api.mock.calls.map(([path])=>path).filter(path=>path.startsWith(prefix));
  const unbound=(why:string,branch:string|null='feature')=>({passed:false,reason:'no_passing_run',sought:record,found:[],unbound:[{id:42,branch,why}]});
  const full=(event='labeled')=>Array.from({length:100},()=>({event}));

  it('takes a merge commit\'s passing run, reading the latest attempt\'s jobs',async()=>{
    const api=fakeApi();
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual({passed:true,reason:'passed',runId:42});
    expect(api.mock.calls.map(([path])=>path)).toContain(`actions/workflows/ci.yml/runs?head_sha=${H}&event=pull_request&per_page=100`);
    expect(api.mock.calls.find(([path])=>path.startsWith('actions/runs/42/jobs?'))?.[0]).toContain('filter=latest');
  });
  it('finds a squash merge\'s pull request through GitHub\'s list for the commit',async()=>{
    const pulls=[{merge_commit_sha:M,head:{sha:H}}];
    expect(await pullRequestResult({...base,parents:[B],api:fakeApi({pulls})})).toEqual({passed:true,reason:'passed',runId:42});
    expect(await pullRequestResult({...base,parents:[B],api:fakeApi({pulls:[{merge_commit_sha:'e'.repeat(40),head:{sha:H}}]})}))
      .toEqual({passed:false,reason:'no_pull_request'});
  });
  it('runs everything when the record names an older base, and says what it sought and found',async()=>{
    expect(await pullRequestResult({...base,parents:[B,H],api:fakeApi({jobNames:['build',recordName(T,H)]})}))
      .toEqual({passed:false,reason:'no_passing_run',sought:record,
        found:[{id:42,status:'completed',conclusion:'success',records:[recordName(T,H)]}]});
  });
  it('never counts a fork\'s run, even a completed, successful one holding the exact record',async()=>{
    for (const headRepository of [{full_name:'fork/r'},null]) {
      expect(await pullRequestResult({...base,parents:[B,H],api:fakeApi({headRepository})}),JSON.stringify(headRepository))
        .toEqual({passed:false,reason:'no_passing_run',sought:record,found:[]});
    }
  });
  it('waits for an unfinished run, then takes it, saying once that it waits',async()=>{
    const sleep=vi.fn(async()=>{}), log=vi.fn();
    const api=fakeApi({polls:['in_progress','in_progress','completed']});
    expect(await pullRequestResult({...base,parents:[B,H],api,sleep,log})).toEqual({passed:true,reason:'passed',runId:42});
    expect(sleep.mock.calls).toEqual([[10_000],[10_000]]);
    expect(log.mock.calls).toEqual([[{waiting:true,record,runs:[42]}]]);
  });
  it('gives up after the wait, saying what it sought and found',async()=>{
    let clock=0;
    const result=await pullRequestResult({...base,parents:[B,H],api:fakeApi({polls:['in_progress']}),
      now:()=>clock,sleep:async(ms:number)=>{clock+=ms*100;}});
    expect(result).toEqual({passed:false,reason:'timeout',sought:record,
      found:[{id:42,status:'in_progress',conclusion:null,records:[record]}]});
  });
  it('repeats nothing a fork\'s run chose, in its answer or in what it logs',async()=>{
    const forkJobNames=['::error::fork chosen','tested tree fork chosen'];
    for (const polls of [['completed'],['in_progress','completed'],['in_progress']] as Poll[][]) {
      let clock=0;
      const log=vi.fn();
      const result=await pullRequestResult({...base,parents:[B,H],log,api:fakeApi({polls,forkJobNames,jobNames:['build']}),
        now:()=>clock,sleep:async(ms:number)=>{clock+=ms*100;}});
      expect(result.passed).toBe(false);
      if (polls[0]==='in_progress') expect(log.mock.calls,polls.join()).toEqual([[{waiting:true,record,runs:[42]}]]);
      const said=JSON.stringify([result,log.mock.calls]);
      for (const name of [...forkJobNames,'fork chosen','fork/r']) expect(said,polls.join()).not.toContain(name);
      expect(said).not.toContain('43');
    }
  });
  it('does not take a run whose head branch also has a pull request against another base',async()=>{
    const branchPulls=[mainPull(9),mainPull(10,{base:{ref:'side',repo:{full_name:repo}}})];
    expect(await pullRequestResult({...base,parents:[B,H],api:fakeApi({branchPulls})})).toEqual(unbound('other_base'));
  });
  it('does not take a run whose head branch has a pull request against main of another repository',async()=>{
    const branchPulls=[mainPull(9,{base:{ref:'main',repo:{full_name:'x/r'}}})];
    expect(await pullRequestResult({...base,parents:[B,H],api:fakeApi({branchPulls})})).toEqual(unbound('other_base'));
  });
  it('does not take a run whose head branch has a pull request whose base was changed',async()=>{
    const events=()=>[{event:'labeled'},{event:'base_ref_changed'}];
    expect(await pullRequestResult({...base,parents:[B,H],api:fakeApi({events})})).toEqual(unbound('base_changed'));
  });
  it('finds a base change on a later page of events',async()=>{
    const api=fakeApi({events:(_,page)=>page===1?full():[{event:'base_ref_changed'}]});
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual(unbound('base_changed'));
    expect(pathsRead(api,'issues/')).toEqual(['issues/9/events?per_page=100&page=1','issues/9/events?per_page=100&page=2']);
  });
  it('does not take a run whose pull request has more events than it reads',async()=>{
    const api=fakeApi({events:()=>full()});
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual(unbound('too_many_events'));
    expect(pathsRead(api,'issues/')).toHaveLength(10);
  });
  it('does not take a run whose head branch lists no pull request',async()=>{
    expect(await pullRequestResult({...base,parents:[B,H],api:fakeApi({branchPulls:[]})})).toEqual(unbound('no_pull_request'));
  });
  it('does not take a run whose head branch lists more pull requests than it reads',async()=>{
    const branchPulls=Array.from({length:100},(_,i)=>mainPull(i+1));
    expect(await pullRequestResult({...base,parents:[B,H],api:fakeApi({branchPulls})})).toEqual(unbound('too_many_pull_requests'));
  });
  it('lists a run whose head branch is missing altogether with a null branch',async()=>{
    const api=fakeApi({noHeadBranch:true});
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual(unbound('no_head_branch',null));
    expect(pathsRead(api,'pulls?')).toEqual([]);
  });
  it('does not take a run with no head branch, and asks for no pull requests',async()=>{
    const api=fakeApi({headBranch:null});
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual(unbound('no_head_branch',null));
    expect(pathsRead(api,'pulls?')).toEqual([]);
  });
  it('fails the lookup when the list holds a pull request from another head branch',async()=>{
    const api=fakeApi({branchPulls:[mainPull(9),mainPull(10,{head:{ref:'elsewhere'}})]});
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual({passed:false,reason:'lookup_failed',error:'unexpected_pull_request_list'});
    expect(runsRead(api)).toBe(4);
  });
  it('fails the lookup when the events are not a list',async()=>{
    const api=fakeApi({events:()=>({message:'Server Error'})});
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual({passed:false,reason:'lookup_failed',error:'unexpected_event_list'});
    expect(runsRead(api)).toBe(4);
  });
  it('reads a head branch\'s pull requests once while waiting, and once more to confirm a pass',async()=>{
    const api=fakeApi({polls:['in_progress','in_progress','completed']});
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual({passed:true,reason:'passed',runId:42});
    expect(pathsRead(api,'pulls?')).toHaveLength(2);
  });
  it('reads a head branch\'s pull requests once for a pass on the first poll',async()=>{
    const api=fakeApi();
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual({passed:true,reason:'passed',runId:42});
    expect(pathsRead(api,'pulls?')).toHaveLength(1);
  });
  it('does not take a run that appeared after its branch was looked up, when a pull request against another base came with it',async()=>{
    const branchPulls=(look:number)=>look===0?[mainPull()]:[mainPull(),mainPull(10,{base:{ref:'side',repo:{full_name:repo}}})];
    const api=fakeApi({polls:['in_progress'],laterRun:true,branchPulls});
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual({passed:false,reason:'no_passing_run',sought:record,found:[],
      unbound:[{id:42,branch:'feature',why:'other_base'},{id:45,branch:'feature',why:'other_base'}]});
  });
  it('does not take a run that appeared after its branch was looked up, when a base change came with it',async()=>{
    let reads=0;
    const api=fakeApi({polls:['in_progress'],laterRun:true,events:()=>reads++===0?[]:[{event:'base_ref_changed'}]});
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual({passed:false,reason:'no_passing_run',sought:record,found:[],
      unbound:[{id:42,branch:'feature',why:'base_changed'},{id:45,branch:'feature',why:'base_changed'}]});
  });
  it('doubts every passing run of a branch the confirming lookup doubts, not only the one it confirmed',async()=>{
    const branchPulls=(look:number)=>look===0?[mainPull()]:[mainPull(),mainPull(10,{base:{ref:'side',repo:{full_name:repo}}})];
    const api=fakeApi({polls:['in_progress','completed'],laterRun:true,branchPulls});
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual({passed:false,reason:'no_passing_run',sought:record,found:[],
      unbound:[{id:42,branch:'feature',why:'other_base'},{id:45,branch:'feature',why:'other_base'}]});
  });
  it('confirms every branch with a passing run in the same poll, not only the first',async()=>{
    const side=(number:number,ref:string)=>mainPull(number,{head:{ref},base:{ref:'side',repo:{full_name:repo}}});
    const branchPulls=(look:number)=>look===0?[mainPull()]:[mainPull(),side(10,'feature')];
    const otherPulls=(look:number)=>look===0?[mainPull(11,{head:{ref:'other'}})]:[mainPull(11,{head:{ref:'other'}}),side(12,'other')];
    const api=fakeApi({polls:['in_progress','completed'],otherBranchRun:'follows',branchPulls,otherPulls});
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual({passed:false,reason:'no_passing_run',sought:record,found:[],
      unbound:[{id:42,branch:'feature',why:'other_base'},{id:44,branch:'other',why:'other_base'}]});
  });
  it('rides out a confirming lookup that fails once, and takes the run once it answers',async()=>{
    const sleep=vi.fn(async()=>{});
    const api=fakeApi({polls:['in_progress','completed'],branchPulls:(look:number)=>look===1?Error('github_request_failed:502'):[mainPull()]});
    expect(await pullRequestResult({...base,parents:[B,H],api,sleep})).toEqual({passed:true,reason:'passed',runId:42});
    expect([runsRead(api),pathsRead(api,'pulls?').length,sleep.mock.calls.length]).toEqual([3,3,2]);
  });
  it('never passes while the confirming lookup keeps failing',async()=>{
    const api=fakeApi({polls:['in_progress','completed'],branchPulls:(look:number)=>look===0?[mainPull()]:Error('github_request_failed:502')});
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual({passed:false,reason:'lookup_failed',error:'github_request_failed:502'});
    expect(runsRead(api)).toBe(5);
  });
  it('reads every pull request\'s events, not only the first one\'s',async()=>{
    const api=fakeApi({branchPulls:[mainPull(9),mainPull(10)],events:(number:number)=>number===10?[{event:'base_ref_changed'}]:[]});
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual(unbound('base_changed'));
  });
  it('leaves a doubted run out of what it logs while waiting',async()=>{
    const log=vi.fn();
    await pullRequestResult({...base,parents:[B,H],log,api:fakeApi({polls:['in_progress','completed'],otherBranchRun:'unfinished'})});
    expect(log.mock.calls).toEqual([[{waiting:true,record,runs:[42]}]]);
  });
  it('does not keep a failed branch lookup, and takes the run once a later one answers',async()=>{
    const api=fakeApi({branchPulls:(look:number)=>look===0?Error('github_request_failed:502'):[mainPull()]});
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual({passed:true,reason:'passed',runId:42});
    expect(pathsRead(api,'pulls?')).toHaveLength(2);
  });
  it('asks nothing about a fork\'s head branch',async()=>{
    const api=fakeApi({headRepository:{full_name:'fork/r'}});
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual({passed:false,reason:'no_passing_run',sought:record,found:[]});
    expect(pathsRead(api,'pulls?')).toEqual([]);
  });
  it('asks for the head branch\'s pull requests by owner and branch, and each one\'s events',async()=>{
    const api=fakeApi({headBranch:'feat/x',branchPulls:[mainPull(9,{head:{ref:'feat/x'}})]});
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual({passed:true,reason:'passed',runId:42});
    expect([...pathsRead(api,'pulls?'),...pathsRead(api,'issues/')])
      .toEqual(['pulls?state=all&head=o%3Afeat%2Fx&per_page=100','issues/9/events?per_page=100&page=1']);
  });
  it('says which runs it left out for doubt when it gives up after the wait',async()=>{
    let clock=0;
    const result=await pullRequestResult({...base,parents:[B,H],api:fakeApi({polls:['in_progress'],otherBranchRun:true}),
      now:()=>clock,sleep:async(ms:number)=>{clock+=ms*100;}});
    expect(result).toEqual({passed:false,reason:'timeout',sought:record,
      found:[{id:42,status:'in_progress',conclusion:null,records:[record]}],unbound:[{id:44,branch:'other',why:'other_base'}]});
  });
  it('runs everything when the lookup fails, saying why',async()=>{
    const api=vi.fn(async()=>{throw Error('github_request_failed:500');});
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual({passed:false,reason:'lookup_failed',error:'github_request_failed:500'});
    expect(api).toHaveBeenCalledTimes(1);
  });
  it('names a malformed response\'s own error rather than none',async()=>{
    const result=await pullRequestResult({...base,parents:[B,H],api:fakeApi({polls:['malformed']})});
    expect(result).toMatchObject({passed:false,reason:'lookup_failed'});
    expect(result.error).toMatch(/\S/);
  });
  it('rides out one failed poll between two good ones',async()=>{
    const sleep=vi.fn(async()=>{});
    const api=fakeApi({polls:['in_progress','fail','completed']});
    expect(await pullRequestResult({...base,parents:[B,H],api,sleep})).toEqual({passed:true,reason:'passed',runId:42});
    expect(sleep).toHaveBeenCalledTimes(2);
  });
  it('rides out three failed polls in a row, and counts again after a good one',async()=>{
    const api=fakeApi({polls:['fail','fail','fail','in_progress','fail','fail','fail','completed']});
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual({passed:true,reason:'passed',runId:42});
  });
  it('runs everything on the fourth failed poll in a row',async()=>{
    const sleep=vi.fn(async()=>{});
    const api=fakeApi({polls:['in_progress','fail','fail','fail','fail','completed']});
    expect(await pullRequestResult({...base,parents:[B,H],api,sleep}))
      .toEqual({passed:false,reason:'lookup_failed',error:'github_request_failed:502'});
    expect(runsRead(api)).toBe(5);
    expect(sleep).toHaveBeenCalledTimes(4);
  });
  it('keeps the wait\'s limit while polls fail, and never passes on failures alone',async()=>{
    let clock=0;
    const result=await pullRequestResult({...base,parents:[B,H],api:fakeApi({polls:['in_progress','fail']}),
      now:()=>clock,sleep:async(ms:number)=>{clock+=ms*100;}});
    expect(result).toEqual({passed:false,reason:'timeout',sought:record,
      found:[{id:42,status:'in_progress',conclusion:null,records:[record]}]});
    for (const polls of [['fail'],['malformed'],['fail','malformed','fail','malformed']] as Poll[][]) {
      expect((await pullRequestResult({...base,parents:[B,H],api:fakeApi({polls})})).passed,polls.join()).toBe(false);
    }
  });
});

describe('the warning for a failed lookup',()=>{
  it('keeps the message on its one line and lets it start no workflow command',()=>{
    expect(lookupWarning('github_request_failed:500'))
      .toBe('::warning::Could not read the pull request\'s result (github_request_failed:500); running every check.');
    const line=lookupWarning('bad\n::error::x\r\n::set-output name=passed::true');
    expect(line.split('\n')).toHaveLength(1);
    expect(line.slice('::warning::'.length)).not.toContain('::');
    expect(lookupWarning('')).toContain('(unknown error)');
  });
});
