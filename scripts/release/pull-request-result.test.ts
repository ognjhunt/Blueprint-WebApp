// @vitest-environment node
import { describe,it,expect,vi } from 'vitest';
import { recordName,testedRecord,verdict,pullRequestResult,lookupWarning } from './pull-request-result.mjs';
const T='a'.repeat(40), B='b'.repeat(40), H='c'.repeat(40), M='d'.repeat(40), repo='o/r';
const record=recordName(T,B);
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
});

describe('what main takes from a pull request',()=>{
  type Poll='in_progress'|'completed'|'fail'|'malformed';
  // The real response shape: `head_repository` is where the pull request's head lives, `repository` is always this one.
  const fakeApi=({pulls=[] as unknown[],jobNames=[record],polls=['completed'] as Poll[],headRepository={full_name:repo} as {full_name:string}|null,
    forkJobNames=null as string[]|null}={})=>{
    let looks=0;
    return vi.fn(async(path:string)=>{
      if (path===`commits/${M}/pulls`) return pulls;
      if (path.startsWith('actions/workflows/ci.yml/runs?')) {
        const poll=polls[Math.min(looks++,polls.length-1)];
        if (poll==='fail') throw Error('github_request_failed:502');
        if (poll==='malformed') return {message:'Server Error'};
        const runs=[{id:42,status:poll,conclusion:poll==='completed'?'success':null,head_repository:headRepository,repository:{full_name:repo}}];
        if (forkJobNames) runs.push({...runs[0],id:43,head_repository:{full_name:'fork/r'}});
        return {workflow_runs:runs};
      }
      if (path.startsWith('actions/runs/42/jobs?')) return {jobs:jobNames.map(name=>({name,status:'completed',conclusion:'success'}))};
      if (forkJobNames && path.startsWith('actions/runs/43/jobs?')) return {jobs:forkJobNames.map(name=>({name}))};
      throw Error(`unexpected ${path}`);
    });
  };
  const base={repository:repo,sha:M,tree:T,base:B,sleep:async()=>{},now:()=>0};
  const runsRead=(api:ReturnType<typeof fakeApi>)=>api.mock.calls.filter(([path])=>path.startsWith('actions/workflows/')).length;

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
