// @vitest-environment node
import { describe,it,expect,vi } from 'vitest';
import { recordName,testedRecord,verdict,pullRequestResult } from './pull-request-result.mjs';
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
  const fakeApi=({pulls=[] as unknown[],jobNames=[record],statuses=['completed']}={})=>{
    let looks=0;
    return vi.fn(async(path:string)=>{
      if (path===`commits/${M}/pulls`) return pulls;
      if (path.startsWith('actions/workflows/ci.yml/runs?')) {
        const status=statuses[Math.min(looks++,statuses.length-1)];
        return {workflow_runs:[{id:42,status,conclusion:status==='completed'?'success':null,head_repository:{full_name:repo}}]};
      }
      if (path.startsWith('actions/runs/42/jobs?')) return {jobs:jobNames.map(name=>({name,status:'completed',conclusion:'success'}))};
      throw Error(`unexpected ${path}`);
    });
  };
  const base={repository:repo,sha:M,tree:T,base:B,sleep:async()=>{},now:()=>0};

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
  it('runs everything when the record names an older base',async()=>{
    expect(await pullRequestResult({...base,parents:[B,H],api:fakeApi({jobNames:[recordName(T,H)]})}))
      .toEqual({passed:false,reason:'no_passing_run'});
  });
  it('waits for an unfinished run, then takes it',async()=>{
    const sleep=vi.fn(async()=>{});
    const api=fakeApi({statuses:['in_progress','in_progress','completed']});
    expect(await pullRequestResult({...base,parents:[B,H],api,sleep})).toEqual({passed:true,reason:'passed',runId:42});
    expect(sleep.mock.calls).toEqual([[10_000],[10_000]]);
  });
  it('gives up after the wait',async()=>{
    let clock=0;
    const result=await pullRequestResult({...base,parents:[B,H],api:fakeApi({statuses:['in_progress']}),
      now:()=>clock,sleep:async(ms:number)=>{clock+=ms*100;}});
    expect(result).toEqual({passed:false,reason:'timeout'});
  });
  it('runs everything when the lookup fails',async()=>{
    const api=vi.fn(async()=>{throw Error('github_request_failed:500');});
    expect(await pullRequestResult({...base,parents:[B,H],api})).toEqual({passed:false,reason:'lookup_failed'});
  });
});
