// 运行态同步自测：pruneRegistry 对内存权威（workspaceRegistry 形状的假对象）是否生效。
import { pruneRegistry, syncGhosts } from './lib/core.js';

const archived = ['session-g1', 'session-keep'];
const pinned = ['session-g1'];
const record = { sessionIds: ['session-g1', 'session-keep'] };
const calls = [];
const registry = {
  get archivedSessionIds() { return archived; },
  get pinnedSessionIds() { return pinned; },
  async unarchiveSession(id) { calls.push('unarchive:' + id); const i = archived.indexOf(id); if (i >= 0) archived.splice(i, 1); },
  async unpinSession(id) { calls.push('unpin:' + id); const i = pinned.indexOf(id); if (i >= 0) pinned.splice(i, 1); },
  list() { return [{ id: 'ws1', record, async detachSession(id) { calls.push('detach:' + id); record.sessionIds = record.sessionIds.filter((x) => x !== id); } }]; },
};

let pass = 0, fail = 0;
const check = (name, cond, detail) => { if (cond) { pass++; console.log('  ok  ' + name); } else { fail++; console.log('  FAIL ' + name + ' :: ' + (detail || '')); } };

const r = await pruneRegistry(registry, ['session-g1']);
check('ok=true', r.ok === true, JSON.stringify(r));
check('从归档集移除', !archived.includes('session-g1') && archived.includes('session-keep'), JSON.stringify(archived));
check('从置顶集移除', !pinned.includes('session-g1'), JSON.stringify(pinned));
check('从工作区 record.sessionIds 移除', !record.sessionIds.includes('session-g1') && record.sessionIds.includes('session-keep'), JSON.stringify(record.sessionIds));
check('三步都走过', calls.includes('unarchive:session-g1') && calls.includes('unpin:session-g1') && calls.includes('detach:session-g1'), JSON.stringify(calls));
check('不相关 id 不被动', record.sessionIds.length === 1 && archived.length === 1, JSON.stringify({ record, archived }));

const bad = await pruneRegistry(null, ['session-g1']);
check('registry 缺失如实报错', bad.ok === false && /workspaceRegistry/.test(bad.error || ''), JSON.stringify(bad));

// syncGhosts 的返回里必须带完整 id 列表（运行态同步的输入）
const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
const { tmpdir } = await import('node:os');
const { join } = await import('node:path');
const home = mkdtempSync(join(tmpdir(), 'sd-prune-test-'));
mkdirSync(join(home, 'storages'), { recursive: true });
mkdirSync(join(home, 'sessions'), { recursive: true });
writeFileSync(join(home, 'storages', 'workspace.json'), JSON.stringify({ global: { archivedSessionIds: ['session-g1'], pinnedSessionIds: [] }, tables: { workspaces: { w: { sessionIds: ['session-g1'] } } } }));
const dry = syncGhosts({ home, apply: false });
check('dry-run 带 ghostIds', Array.isArray(dry.ghostIds) && dry.ghostIds[0] === 'session-g1', JSON.stringify(dry));
const real = syncGhosts({ home, apply: true });
check('apply 带 ghostIds 且 removed=1', real.applied === true && real.removed === 1 && real.ghostIds[0] === 'session-g1', JSON.stringify(real));
rmSync(home, { recursive: true, force: true });

console.log(`prune 自测：${pass} 通过 / ${fail} 失败`);
if (fail) process.exit(1);
