/* 防掉格式 v1.0.0 —— 开场白 / 状态栏掉格式兜底 */
const MODULE = 'format_guard';
const VERSION = '1.0.0';
const ctx = () => SillyTavern.getContext();
function S() {
    const all = ctx().extensionSettings; if (!all[MODULE]) all[MODULE] = {};
    const s = all[MODULE];
    const d = { render: true, repair: true, remind: true, tags: '', learned: [] };
    for (const k in d) if (s[k] === undefined) s[k] = d[k];
    return s;
}
const save = () => { try { ctx().saveSettingsDebounced(); } catch (e) { /* */ } };
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* ---------- 标签：手动填写 + 自动学习 ---------- */
function tagList() {
    const s = S();
    const manual = s.tags.split(/[\s,，、]+/).map(x => x.replace(/[<>/]/g, '').trim()).filter(Boolean);
    return [...new Set([...manual, ...(s.learned || [])])];
}
const SKIP = new Set(['div', 'span', 'p', 'br', 'b', 'i', 'u', 's', 'em', 'strong', 'q', 'a', 'img', 'style', 'script', 'html', 'head', 'body', 'details', 'summary', 'table', 'tr', 'td', 'th', 'ul', 'ol', 'li', 'font', 'center', 'small', 'pre', 'code', 'think', 'thinking', 'meta', 'title', 'section', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'button', 'input', 'label', 'svg', 'path']);
function learn(text) {
    const s = S(); let changed = false;
    const re = /<([^\s<>\/"'=]{1,24})>[\s\S]{10,}?<\/\1>/g; let m;
    while ((m = re.exec(text))) {
        const t = m[1]; if (SKIP.has(t.toLowerCase())) continue;
        if (!s.learned.includes(t)) { s.learned.push(t); changed = true; }
        // 记住开头第一行的样子，补标签时用来定位
        const first = m[0].slice(t.length + 2).replace(/^\s+/, '').split('\n')[0];
        const head = (first.match(/^\[?[^|\]：:\s]{1,12}/) || [''])[0];
        s.heads = s.heads || {}; if (head && s.heads[t] !== head) { s.heads[t] = head; changed = true; }
    }
    if (s.learned.length > 20) s.learned = s.learned.slice(-20);
    if (changed) { save(); remind(); paintTags(); }
}

/* ---------- 修复消息文字 ---------- */
function repairText(text) {
    let t = String(text ?? ''); const orig = t;
    for (const tag of tagList()) {
        const open = new RegExp('<' + reEsc(tag) + '(\\s[^>]*)?>'), close = '</' + tag + '>';
        const hasO = open.test(t), ci = t.lastIndexOf(close);
        if (ci >= 0 && !hasO) {
            // 缺开头：按上次记住的开头行定位，否则找结束标签前连续的 [..] 行块
            const before = t.slice(0, ci); let at = -1;
            const head = (S().heads || {})[tag];
            if (head) { const lines = before.split('\n'); let pos = 0, hit = -1; for (const ln of lines) { if (ln.trimStart().startsWith(head)) { hit = pos; break; } pos += ln.length + 1; } at = hit; }
            if (at < 0) {
                const lines = before.replace(/\s+$/, '').split('\n'); let k = lines.length;
                while (k > 0 && /^\s*\[/.test(lines[k - 1])) k--;
                if (k < lines.length) at = lines.slice(0, k).join('\n').length + (k ? 1 : 0);
            }
            if (at < 0) at = Math.max(0, before.lastIndexOf('\n\n') + 2);
            t = t.slice(0, at) + '<' + tag + '>\n' + t.slice(at);
        } else if (hasO && ci < 0) {
            // 缺结尾：补在末尾（若有未闭合的代码块，补在代码块结束前）
            t = t.replace(/\s*$/, '') + '\n' + close;
        }
    }
    // 代码块围栏不成对：补上结尾 ```
    const fences = (t.match(/^\s*```/gm) || []).length;
    if (fences % 2 === 1) t = t.replace(/\s*$/, '') + '\n```';
    return t === orig ? null : t;
}
async function repairMessage(id, quiet) {
    const c = ctx(); const m = c.chat?.[id]; if (!m || m.is_user || typeof m.mes !== 'string') return false;
    const fixed = repairText(m.mes); if (!fixed) { if (!quiet) toastr.info('这条没发现掉格式', '防掉格式'); return false; }
    m.mes = fixed;
    if (Array.isArray(m.swipes) && Number.isInteger(m.swipe_id)) m.swipes[m.swipe_id] = fixed;
    try { c.updateMessageBlock(id, m); } catch (e) { /* */ }
    try { await c.saveChat(); } catch (e) { /* */ }
    if (!quiet) toastr.success('已补好格式', '防掉格式');
    return true;
}

/* ---------- 代码块兜底渲染（开场白 / 美化变成代码时） ---------- */
function looksHtml(code) {
    return /^\s*(<!DOCTYPE\s+html|<html[\s>])/i.test(code) || /<body[\s>]/i.test(code) || (/<style[\s>]/i.test(code) && /<\/div>/i.test(code));
}
function renderBlocks(root) {
    if (!S().render) return;
    (root || document).querySelectorAll('.mes_text pre').forEach(pre => {
        if (pre.dataset.fg) return;
        const code = pre.querySelector('code') || pre; const src = code.textContent || '';
        if (!looksHtml(src)) return;
        pre.dataset.fg = '1';
        const fid = 'fg' + Math.random().toString(36).slice(2, 9);
        const doc = (/<html[\s>]/i.test(src) ? src : `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>${src}</body></html>`)
            .replace(/<\/body>|$/i, m => `<script>(function(){var f=function(){parent.postMessage({fg:'${fid}',h:Math.max(document.documentElement.scrollHeight,document.body?document.body.scrollHeight:0)},'*')};addEventListener('load',f);new ResizeObserver(f).observe(document.documentElement);setTimeout(f,300);setTimeout(f,1500)})();<\/script>` + m);
        const fr = document.createElement('iframe');
        fr.className = 'fg-frame'; fr.dataset.fgId = fid;
        fr.setAttribute('sandbox', 'allow-scripts allow-popups allow-forms allow-modals');
        fr.srcdoc = doc;
        pre.replaceWith(fr);
    });
}
window.addEventListener('message', e => {
    const d = e.data; if (!d || !d.fg) return;
    const fr = document.querySelector(`iframe[data-fg-id="${d.fg}"]`); if (fr && d.h) fr.style.height = Math.ceil(d.h) + 'px';
});
// 等「酒馆助手」等渲染器先处理，仍是代码的再兜底
let rt = 0; const later = () => { clearTimeout(rt); rt = setTimeout(() => renderBlocks(), 900); };

/* ---------- 发送时提醒 AI 保持格式 ---------- */
function remind() {
    const c = ctx(); const tags = tagList();
    const txt = S().remind && tags.length ? `[格式要求] 回复中的状态栏必须完整输出，开始标签和结束标签都不能少：${tags.map(t => `<${t}>…</${t}>`).join('、')}，内部格式与之前保持完全一致；若之前用代码块包裹，代码块开头和结尾的 \`\`\` 也不能少。` : '';
    try { c.setExtensionPrompt(MODULE, txt, 1, 0, false, 0); } catch (e) { /* */ }
}

/* ---------- 设置面板 ---------- */
function paintTags() { const el = document.querySelector('#fg-learned'); if (el) el.textContent = (S().learned || []).length ? S().learned.map(t => `<${t}>`).join(' ') : '（还没识别到）'; }
function mountSettings() {
    if (document.querySelector('#fg-settings')) return;
    const host = document.querySelector('#extensions_settings2') || document.querySelector('#extensions_settings'); if (!host) return;
    const s = S();
    const box = document.createElement('div'); box.id = 'fg-settings';
    box.innerHTML = `<div class="inline-drawer"><div class="inline-drawer-toggle inline-drawer-header"><b>防掉格式 v${VERSION}</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
<div class="inline-drawer-content fg-set">
<label><input type="checkbox" data-k="render"> 开场白 / 美化变成代码时自动显示成界面</label>
<label><input type="checkbox" data-k="repair"> AI 回复后自动补全状态栏缺的标签和 \`\`\`</label>
<label><input type="checkbox" data-k="remind"> 每次发送时提醒 AI 保持状态栏格式</label>
<div>状态栏标签 <small>自动识别，也可以手动填，空格分隔，如：速速吃瓜 status</small></div>
<textarea data-k="tags" placeholder="不填也行，会自动识别"></textarea>
<small>已识别：<span id="fg-learned"></span></small>
<span class="fg-btn" data-a="fix">修复最后一条</span><span class="fg-btn" data-a="scan">重新渲染当前聊天</span><span class="fg-btn" data-a="clear">清空已识别</span>
</div></div>`;
    host.appendChild(box);
    box.querySelectorAll('input[data-k]').forEach(i => { i.checked = !!s[i.dataset.k]; i.addEventListener('change', () => { s[i.dataset.k] = i.checked; save(); remind(); if (i.dataset.k === 'render' && i.checked) renderBlocks(); }); });
    const ta = box.querySelector('textarea'); ta.value = s.tags; ta.addEventListener('input', () => { s.tags = ta.value; save(); remind(); });
    box.addEventListener('click', e => {
        const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
        if (a === 'fix') { const ch = ctx().chat || []; for (let i = ch.length - 1; i >= 0; i--) if (!ch[i].is_user) { repairMessage(i); break; } }
        if (a === 'scan') { scanChat(); renderBlocks(); toastr.success('已重新检查', '防掉格式'); }
        if (a === 'clear') { s.learned = []; s.heads = {}; save(); remind(); paintTags(); }
    });
    paintTags();
}

/* ---------- 消息上的「修复格式」按钮 ---------- */
function addButtons() {
    document.querySelectorAll('#chat .mes[is_user="false"]').forEach(m => {
        const box = m.querySelector('.extraMesButtons'); if (!box || box.querySelector('.fg-mes-btn')) return;
        const b = document.createElement('div'); b.className = 'mes_button fg-mes-btn fa-solid fa-wand-magic-sparkles interactable'; b.title = '修复格式'; b.tabIndex = 0;
        box.prepend(b);
    });
}
document.addEventListener('click', e => {
    const b = e.target.closest('.fg-mes-btn'); if (!b) return;
    const id = Number(b.closest('.mes')?.getAttribute('mesid')); if (Number.isFinite(id)) repairMessage(id);
});

function scanChat() { (ctx().chat || []).forEach(m => { if (!m.is_user && typeof m.mes === 'string') learn(m.mes); }); }

/* ---------- 启动 ---------- */
jQuery(() => {
    const c = ctx(); const ev = c.eventSource, T = c.eventTypes || c.event_types;
    mountSettings(); remind();
    ev.on(T.MESSAGE_RECEIVED, async id => {
        const m = c.chat?.[id]; if (!m || m.is_user) return;
        if (S().repair) await repairMessage(id, true);
        learn(m.mes || '');
    });
    const onRender = () => { addButtons(); later(); };
    [T.CHARACTER_MESSAGE_RENDERED, T.USER_MESSAGE_RENDERED, T.MESSAGE_UPDATED, T.MESSAGE_SWIPED, T.MESSAGE_EDITED, T.MORE_MESSAGES_LOADED].filter(Boolean).forEach(x => ev.on(x, onRender));
    ev.on(T.CHAT_CHANGED, () => { scanChat(); remind(); setTimeout(onRender, 300); });
    setTimeout(() => { scanChat(); onRender(); }, 1500);
});
