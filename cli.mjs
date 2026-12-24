#!/usr/bin/env node
/**
 * dsh-session-del 命令行入口 —— 与插件共用 lib/core.js，所以逻辑只有一份。
 *
 * 用途：DSH 没重启（插件还是旧代码）时，或者想在有终端的地方（U 盘、别人电脑）删会话，
 * 直接跑这个就行，不必重启宿主。
 *
 * 用法：
 *   node cli.mjs list [--only all|archived|visible|ghost|unpinned] [--limit N]
 *   node cli.mjs delete <id或8位前缀> [<id> ...] [--apply] [--include-pinned]
 *   node cli.mjs sync-ghosts [--apply]
 *   node cli.mjs trash
 *   node cli.mjs restore <batch> [--names a,b]
 *   node cli.mjs purge [--apply] [--min-age 30]
 *   node cli.mjs home            # 打印推导出的 DSH_HOME 与各路径
 *
 * 纪律：delete 默认预演，--apply 才动盘；目标先移到 session-trash/（可恢复），从不直接删。
 */
import {
  deleteSessions, dshHome, listSessions, listTrash, paths, purgeTrash, restoreTrash, syncGhosts,
} from './lib/core.js';

const argv = process.argv.slice(2);
const cmd = (argv.shift() || 'help').toLowerCase();

function flag(name) {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const next = argv[i + 1];
  if (next === undefined || next.startsWith('--')) return true;
  argv.splice(i, 2);
  return next;
}
const positional = () => argv.filter((a) => !a.startsWith('--'));

function line(s = '') { process.stdout.write(`${s}\n`); }
function json(v) { line(JSON.stringify(v, null, 2)); }

function ts(ms) {
  if (!ms) return '-';
  return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
}

switch (cmd) {
  case 'home': {
    json({ DSH_HOME: dshHome(), ...paths(dshHome()) });
    break;
  }
  case 'list': {
    const only = flag('only') || 'all';
    const limit = Number(flag('limit') || 200);
    const data = listSessions();
    if (!data.ok) line(`索引读取失败：${data.indexError}`);
    line(`home=${data.home}`);
    line(`磁盘 ${data.totals.disk} · 可见 ${data.totals.visible} · 归档 ${data.totals.archived} · 置顶 ${data.totals.pinned} · 幽灵 ${data.totals.ghost} · ${data.totals.sizeMB} MB`);
    let rows = data.sessions;
    if (only === 'archived') rows = rows.filter((r) => r.archived);
    else if (only === 'visible') rows = rows.filter((r) => r.visible && !r.ghost);
    else if (only === 'ghost') rows = rows.filter((r) => r.ghost);
    else if (only === 'unpinned') rows = rows.filter((r) => !r.pinned);
    line('');
    line('ID        大小MB  最后修改          可见  归档  置顶  幽灵  标题');
    for (const r of rows.slice(0, limit)) {
      line([
        String(r.short).padEnd(9),
        String(r.sizeMB).padStart(6),
        ts(r.mtime).padEnd(17),
        (r.visible ? '是' : '否').padEnd(5),
        (r.archived ? '是' : '否').padEnd(5),
        (r.pinned ? '是' : '否').padEnd(5),
        (r.ghost ? '是' : '否').padEnd(5),
        String(r.title || '').slice(0, 46),
      ].join(' '));
    }
    if (rows.length > limit) line(`（共 ${rows.length} 条，只显示前 ${limit} 条；用 --limit 调整）`);
    break;
  }
  case 'delete': {
    const ids = positional();
    if (ids.length === 0) { line('要给 id 或 8 位前缀：node cli.mjs delete <id> [--apply]'); process.exit(2); }
    const out = deleteSessions(ids, { apply: flag('apply') === true, includePinned: flag('include-pinned') === true });
    json(out);
    if (out.applied && out.moved) {
      line('');
      line(`完成：移到 ${out.trashDir}`);
      line(`撤销：node cli.mjs restore ${out.trashDir ? out.trashDir.split(/[\\/]/).pop() : ''}`);
    }
    break;
  }
  case 'sync-ghosts': {
    json(syncGhosts({ apply: flag('apply') === true }));
    break;
  }
  case 'trash': {
    const t = listTrash();
    line(`回收区：${t.root}`);
    if (!t.batches.length) { line('（空）'); break; }
    line('');
    line('批次              大小MB  放了几天  项数');
    for (const b of t.batches) {
      line([b.batch.padEnd(16), String(b.sizeMB).padStart(6), String(b.ageDays ?? '-').padStart(9), String(b.items.length).padStart(6)].join(' '));
    }
    break;
  }
  case 'restore': {
    const [batch] = positional();
    if (!batch) { line('要给批次名：node cli.mjs restore <批次>'); process.exit(2); }
    const names = flag('names');
    json(restoreTrash({ batch, names: names && names !== true ? String(names).split(',') : undefined }));
    break;
  }
  case 'purge': {
    json(purgeTrash({ apply: flag('apply') === true, minAgeDays: Number(flag('min-age') || 30) }));
    break;
  }
  default: {
    line('dsh-session-del CLI');
    line('');
    line('  list [--only all|archived|visible|ghost|unpinned] [--limit N]');
    line('  delete <id...> [--apply] [--include-pinned]     # 默认预演');
    line('  sync-ghosts [--apply]');
    line('  trash');
    line('  restore <batch> [--names a,b]');
    line('  purge [--apply] [--min-age 30]');
    line('  home');
    line('');
    line(`DSH_HOME = ${dshHome()}`);
  }
}
