// ValoPlant 战术板复刻 v2 - 多 round + callouts + agent 编号

const ASSETS = './assets';
const SAFE = s => s.replace(/[^A-Za-z0-9_-]/g, '_');
// 这份战术板自己的地址:导出图片和 Markdown 的落款用。跟着当前部署走,不写死域名。
const APP_URL = location.origin + location.pathname;

// fabric 5.3.0 把 textBaseline 写成了不存在的 'alphabetical',Chrome 每画一次字就报一条警告。
// 只把这个词改对,其余照抄库里的原实现(版本锁在 5.3.0,见 index.html;升级 fabric 后这段自动失效)。
if (window.fabric && fabric.version === '5.3.0') {
  fabric.Text.prototype._setTextStyles = function (ctx, charStyle, forMeasuring) {
    ctx.textBaseline = 'alphabetic';
    if (this.path) {
      const base = { center: 'middle', ascender: 'top', descender: 'bottom' }[this.pathAlign];
      if (base) ctx.textBaseline = base;
    }
    ctx.font = this._getFontDeclaration(charStyle, forMeasuring);
  };
}

// 战术存档(自动保存、分享链接、导出的 JSON、存下来的 Lineup)里,棋子图片记的是「存的时候那个站」的绝对地址。
// 换个地址打开(旧站 → 新站、预览 → 正式站),图就得回原站去取:取不到只剩圆环;取到了画布也被跨源图片污染,导不出图。
// 所以恢复图片对象之前,把指向 …/assets/agents|weapons|maps/ 的地址一律改成本站的同一个文件。
// fabric 恢复任何图片都走 Image.fromObject,包这一处就管住读存档、切回合、套用 Lineup 三个入口。存档格式不变。
if (window.fabric && fabric.Image && fabric.Image.fromObject) {
  const fromObject = fabric.Image.fromObject;
  fabric.Image.fromObject = function (object, callback) {
    const m = object && typeof object.src === 'string' && !/^(data|blob):/.test(object.src)
      && object.src.match(/\/assets\/(agents|weapons|maps)\/([\w-]+\.png)(?:[?#].*)?$/);
    return fromObject.call(this, m ? Object.assign({}, object, { src: `${ASSETS}/${m[1]}/${m[2]}` }) : object, callback);
  };
}
// 还在路上的图有几张。往画板上放棋子要等图到了才真的摆上去,AI 一步接一步地摆,下一步得等上一步的到齐(见 boardSettled)
let _imgsComing = 0;
if (window.fabric && fabric.Image && fabric.Image.fromURL) {
  const fromURL = fabric.Image.fromURL;
  fabric.Image.fromURL = function (url, callback, options) {
    _imgsComing++;
    return fromURL.call(this, url, (...got) => { _imgsComing--; if (callback) callback(...got); }, options);
  };
}

const SIZE_BASE = { agent: 44, weapon: 56, marker: 32, ability: 36 };

// 图标都在 index.html 顶上那一套里,这里只引用
const ic = (name, cls = '') => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
// 按钮换状态:图标和字一起换(按钮里是 <svg> + <span class="lbl">,直接写 textContent 会把图标冲掉)
function setBtn(btn, icon, label) {
  if (!btn) return;
  const use = btn.querySelector('use'), lbl = btn.querySelector('.lbl');
  if (use && icon) use.setAttribute('href', '#i-' + icon);
  if (lbl && label != null) lbl.textContent = label;
}
const isCompact = () => matchMedia('(max-width: 999px)').matches;   // 手机 / 平板竖屏的版面,断点和 style.css 里是同一个

const ROLE_COLORS = {
  Duelist:    { color: '#ef4444', i18nKey: 'duelist' },
  Initiator:  { color: '#fbbf24', i18nKey: 'initiator' },
  Sentinel:   { color: '#10b981', i18nKey: 'sentinel' },
  Controller: { color: '#a78bfa', i18nKey: 'controller' },
};
function roleLabel(a) {
  const r = ROLE_COLORS[roleOf(a)];
  return r ? t(r.i18nKey) : roleOf(a);
}
const ROLE_ICONS = {
  Duelist:    '<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M16 16l4 4"/><path d="M19 21l2-2"/>',
  Initiator:  '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  Sentinel:   '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  Controller: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
};
function roleOf(a) { return (a && a.role && a.role.displayName) || 'Unknown'; }
function roleColor(a) { return (ROLE_COLORS[roleOf(a)] || {}).color || '#a78bfa'; }

// 显示名(本地化)/ 英文名(用于文件路径)统一 helper
function nameOf(obj) { return (obj && (obj.displayNameLocal || obj.displayName)) || ''; }
function nameEnOf(obj) { return (obj && obj.displayName) || ''; }
// 官方的中文描述里夹着游戏内的富文本标记(<whitebold>稳态剥离</> 这种),显示前去掉
function descOf(obj) { return ((obj && (obj.descriptionLocal || obj.description)) || '').replace(/<\/?[a-zA-Z]*>/g, ''); }

// ================= UI 字符串本地化(覆盖关键 25 个)=================
const I18N = {
  'zh-CN': {
    brandSuffix: '战术板',
    agents: '特工', weapons: '武器', markers: '标记',
    all: '全部', duelist: '决斗', initiator: '先锋', sentinel: '哨位', controller: '控场',
    abilities: '技能', lineupLib: 'Lineup 库', tips: '上手', selectedDetails: '选中详情',
    roundLabel: '回合', play: '播放', stop: '停止', record: '录制', newRound: '新回合',
    aimHere: '练这张图', sand: '沙盘', sandNote: '高低是照俯视图的明暗估的，不是实测 · 拖动转，滚轮或两指放大',
    objects: '对象', saved: '已保存', unsaved: '未保存', saveFail: '保存失败',
    save: '保存', saveTactic: '保存战术', loadTactic: '读取战术', share: '分享', templates: '战术模板', cloud: '云同步', community: '战术广场', crosshair: '准星', folderSync: '本地文件夹', playbooks: 'Playbook 手册',
    ch_title: '准星', ch_import: '准星 code', ch_presets: '职业选手预设', ch_saved: '我的收藏',
    ch_preview: '预览', ch_copy: '复制 code', ch_png: '导出 PNG', ch_share: '分享', ch_board: '在画板上试',
    ch_tip: '游戏内：设置 → 准星 → 顶部「导出」复制 code 粘到这里',
    ch_empty: '尚未保存，粘 code 后点保存按钮',
    ch_editor: '调参', ch_color: '颜色',
    ch_outline: '描边', ch_dot: '中心点', ch_inner: '内线', ch_outer: '外线',
    ch_reset: '恢复默认',
    guide: '攻略中心', guide_title: '攻略中心',
    g_callouts: '地图报点', g_agents: '特工技能', g_weapons: '武器经济',
    g_ranks: '段位排位', g_terms: '新手术语', g_errors: '错误代码',
    g_source: '原创中文攻略 · 致敬 3DM',
    customMap: '自定义图', layers: '图层',
    layers_title: '图层显隐',
    layer_agent: '特工', layer_ability: '技能', layer_weapon: '武器',
    layer_marker: '标记', layer_draw: '箭头 / 形状 / 笔触',
    layer_text: '文字', layer_trail: '移动轨迹',
    layers_allon: '全部显示', layers_alloff: '全部隐藏',
    skins: '皮肤库', skins_title: '皮肤库',
    skins_weapon: '武器', skins_tier: '等级',
    skin_levels: '等级', skin_chromas: '变种',
    shop: '每日商城', shop_title: '每日商城（模拟）',
    shop_reroll: '重摇', shop_tip: '仅为客户端模拟，无法在游戏内购买',
    stats: '统计', stats_title: '个人战术统计',
    tools: '工具', tools_title: '工具集', demo: '演示', spike: '计时', grid: '网格',
    t_stats: '统计', t_timer: '计时器', t_rr: 'RR 计算', t_econ: '经济', t_compare: '对比', t_heat: '热力图', t_daily: '每日训练',
    updateAvail: '发现新版本，点这里刷新', refresh: '刷新',
    callouts: '报点', size: '大小',
    abilityHint: '选中画板上的特工，它的技能会列在这里',
    askAi: '问 AI 教练', luSearch: '搜特工、技能、报点、标题', fKind: '类型', fSite: '点位', fSide: '攻防',
    atk: '进攻', def: '防守', lk_smoke: '烟雾', lk_flash: '闪光', lk_molly: '伤害', lk_recon: '侦察', lk_setup: '布置',
    ctx_dup: '复制', ctx_flipH: '水平翻转', ctx_flipV: '垂直翻转', ctx_rot: '旋转 90°', ctx_rot0: '重置旋转', ctx_big: '效果区放大', ctx_small: '效果区缩小',
    ctx_label: '加文字标签…', ctx_save: '保存为 Lineup…', ctx_tint: '染色', ctx_front: '置顶', ctx_fwd: '上移一层', ctx_bwd: '下移一层', ctx_back: '置底', ctx_del: '删除', langDone: '已切换语言', luJump: '这张图上有 {n} 条{a}的 Lineup',
    boardHint: '点一个特工，再点地图放下', boardHintTpl: '铺一套现成的战术',
    lineupHint: '框选几个棋子，右键「保存为 Lineup」',
    loading: '载入素材…',
    tip1: '特工、武器、标记：拖到地图上，或者点一下再点地图',
    tip2: '选中一个特工，右边列出它的技能，同样能拖、能点',
    tip3: '箭头、圆、矩形：选好工具，在地图上拖出来',
    tip4: '文字：点一下放下，双击再改',
    tip5: '从空白处拖开是框选；⌘A 全选，⌘Z 撤销，Delete 删除',
    tip6: '加一个回合、挪一挪棋子，切换时它们会自己滑过去，还留下轨迹',
    tip7: '右键棋子：复制、翻转、染色、调层级、存成 Lineup',
    hm_title: '快捷键和说明',
    hm_tools: '工具', hm_edit: '选择和编辑', hm_rounds: '回合',
    hm_drag: '放棋子', hm_role: '位置颜色', hm_data: '数据',
  },
  'en-US': {
    brandSuffix: 'Tactic Board',
    agents: 'Agents', weapons: 'Weapons', markers: 'Markers',
    all: 'All', duelist: 'Duelist', initiator: 'Initiator', sentinel: 'Sentinel', controller: 'Controller',
    abilities: 'Abilities', lineupLib: 'Lineups', tips: 'Tips', selectedDetails: 'Selected',
    roundLabel: 'Round', play: 'Play', stop: 'Stop', record: 'Rec', newRound: 'Round',
    aimHere: 'Practice', sand: 'Sandtable', sandNote: 'Heights are estimated from the shading of the top-down map, not measured · Drag to turn, scroll or pinch to zoom',
    objects: 'objects', saved: 'Saved', unsaved: 'Unsaved', saveFail: 'Save failed',
    save: 'Save', saveTactic: 'Save tactic', loadTactic: 'Load tactic', share: 'Share', templates: 'Templates', cloud: 'Sync', community: 'Community', crosshair: 'Crosshair', folderSync: 'Folder', playbooks: 'Playbook',
    ch_title: 'Crosshair Database', ch_import: 'Import code', ch_presets: 'Pro player presets', ch_saved: 'My library',
    ch_preview: 'Preview', ch_copy: 'Copy code', ch_png: 'Export PNG', ch_share: 'Share', ch_board: 'Board preview',
    ch_tip: 'In game: Settings → Crosshair → Export at top, paste the code here',
    ch_empty: 'Empty — paste a code and click Save',
    ch_editor: 'Editor · Tune', ch_color: 'Color',
    ch_outline: 'Outline', ch_dot: 'Center dot', ch_inner: 'Inner lines', ch_outer: 'Outer lines',
    ch_reset: 'Reset defaults',
    guide: 'Guide', guide_title: 'Guide Center',
    g_callouts: 'Callouts', g_agents: 'Agents', g_weapons: 'Weapons',
    g_ranks: 'Ranks', g_terms: 'Glossary', g_errors: 'Errors',
    g_source: 'Original ZH guide · inspired by 3DM',
    customMap: 'Custom map', layers: 'Layers',
    layers_title: 'Layer visibility',
    layer_agent: 'Agents', layer_ability: 'Abilities', layer_weapon: 'Weapons',
    layer_marker: 'Markers', layer_draw: 'Draws (arrows/shapes/pen)',
    layer_text: 'Text', layer_trail: 'Trails',
    layers_allon: 'Show all', layers_alloff: 'Hide all',
    skins: 'Skins', skins_title: 'Skin Library',
    skins_weapon: 'Weapon', skins_tier: 'Tier',
    skin_levels: 'Levels', skin_chromas: 'Chromas',
    shop: 'Shop', shop_title: 'Daily Shop (simulated)',
    shop_reroll: 'Reroll', shop_tip: 'Client-side simulation — cannot purchase in-game',
    stats: 'Stats', stats_title: 'Personal stats',
    tools: 'Tools', tools_title: 'Toolset', demo: 'Demo', spike: 'Spike', grid: 'Grid',
    t_stats: 'Stats', t_timer: 'Timer', t_rr: 'RR calc', t_econ: 'Economy', t_compare: 'Compare', t_heat: 'Heatmap', t_daily: 'Daily',
    updateAvail: 'New version available, click to refresh', refresh: 'Refresh',
    callouts: 'CALLOUTS', size: 'Size',
    abilityHint: 'Select an agent on the board, then drag ability icons here',
    askAi: 'Ask the AI coach', luSearch: 'Agent, ability, callout, title', fKind: 'Type', fSite: 'Site', fSide: 'Side',
    atk: 'Attack', def: 'Defense', lk_smoke: 'Smoke', lk_flash: 'Flash', lk_molly: 'Damage', lk_recon: 'Recon', lk_setup: 'Setup',
    ctx_dup: 'Duplicate', ctx_flipH: 'Flip horizontally', ctx_flipV: 'Flip vertically', ctx_rot: 'Rotate 90°', ctx_rot0: 'Reset rotation', ctx_big: 'Larger area', ctx_small: 'Smaller area',
    ctx_label: 'Add label…', ctx_save: 'Save as Lineup…', ctx_tint: 'Tint', ctx_front: 'Bring to front', ctx_fwd: 'Bring forward', ctx_bwd: 'Send backward', ctx_back: 'Send to back', ctx_del: 'Delete', langDone: 'Language changed', luJump: '{n} {a} lineups on this map',
    boardHint: 'Tap an agent, then tap the map to place it', boardHintTpl: 'Start from a template',
    lineupHint: 'Select objects → right-click "Save as Lineup"',
    loading: 'Loading…',
    tip1: 'Drag agents from the left panel onto the map',
    tip2: 'Select an agent → that agent\'s 5 abilities appear on the right',
    tip3: 'Arrow / Circle / Rect tools — drag on the map to draw',
    tip4: 'Text tool — click to place, double-click to edit',
    tip5: 'Drag empty area = select multiple, ⌘A all, ⌘Z undo, Del delete',
    tip6: 'Switching rounds animates tokens + leaves dashed trails',
    tip7: 'Right-click a token = duplicate / flip / order menu',
    hm_title: 'Shortcuts & Guide',
    hm_tools: 'Tools', hm_edit: 'Select & Edit', hm_rounds: 'Rounds',
    hm_drag: 'Drag & Drop', hm_role: 'Role Colors', hm_data: 'Data',
  },
  'ja-JP': {
    brandSuffix: '戦術ボード',
    agents: 'エージェント', weapons: '武器', markers: 'マーカー',
    all: 'すべて', duelist: 'デュエリスト', initiator: 'イニシエーター', sentinel: 'センチネル', controller: 'コントローラー',
    abilities: 'アビリティ', lineupLib: 'Lineup', tips: 'ヒント', selectedDetails: '選択中',
    roundLabel: 'ラウンド', play: '再生', stop: '停止', record: '録画', newRound: '新規',
    aimHere: '練習', sand: '立体', sandNote: '高低差は平面図の濃淡からの推定で、実測ではありません · ドラッグで回転、ホイールかピンチで拡大',
    objects: '個', saved: '保存済', unsaved: '未保存', saveFail: '保存失敗',
    save: '保存', saveTactic: '戦術を保存', loadTactic: '戦術を読込', share: '共有', templates: 'テンプレート', cloud: '同期', community: 'コミュニティ', crosshair: 'クロスヘア', folderSync: 'ローカル', playbooks: 'Playbook',
    ch_title: 'クロスヘアDB', ch_import: 'コードを取込み', ch_presets: 'プロ選手プリセット', ch_saved: 'マイコレクション',
    ch_preview: 'プレビュー', ch_copy: 'コードをコピー', ch_png: 'PNG書出し', ch_share: '共有', ch_board: 'ボード表示',
    ch_tip: 'ゲーム内：設定 → クロスヘア → 上部「エクスポート」でコードを貼付け',
    ch_empty: 'まだ保存なし、コードを貼って保存',
    ch_editor: 'エディタ・調整', ch_color: '色',
    ch_outline: '輪郭', ch_dot: '中心ドット', ch_inner: '内側ライン', ch_outer: '外側ライン',
    ch_reset: 'デフォルト',
    guide: '攻略', guide_title: '攻略センター',
    g_callouts: 'コールアウト', g_agents: 'エージェント', g_weapons: '武器',
    g_ranks: 'ランク', g_terms: '用語集', g_errors: 'エラー',
    g_source: '中国語オリジナル · 3DM へ敬意',
    customMap: 'カスタムマップ', layers: 'レイヤー',
    layers_title: 'レイヤー表示',
    layer_agent: 'エージェント', layer_ability: 'アビリティ', layer_weapon: '武器',
    layer_marker: 'マーカー', layer_draw: '描画（矢印/図形/ペン）',
    layer_text: 'テキスト', layer_trail: '軌跡',
    layers_allon: '全て表示', layers_alloff: '全て非表示',
    skins: 'スキン', skins_title: 'スキンライブラリ',
    skins_weapon: '武器', skins_tier: 'ティア',
    skin_levels: 'レベル', skin_chromas: 'クロマ',
    shop: 'ショップ', shop_title: 'デイリーショップ（シミュレーション）',
    shop_reroll: 'リロール', shop_tip: 'クライアントシミュレーション — ゲーム内購入不可',
    stats: '統計', stats_title: '個人統計',
    tools: 'ツール', tools_title: 'ツールセット', demo: 'デモ', spike: 'Spike', grid: 'グリッド',
    t_stats: '統計', t_timer: 'タイマー', t_rr: 'RR計算', t_econ: '経済', t_compare: '比較', t_heat: 'ヒート', t_daily: 'デイリー',
    updateAvail: '新バージョン有り、ここをクリックで更新', refresh: '更新',
    callouts: 'CALLOUTS', size: 'サイズ',
    abilityHint: 'ボード上でエージェントを選択し、アビリティをドラッグ',
    askAi: 'AI コーチに聞く', luSearch: 'エージェント・アビリティ・場所', fKind: '種類', fSite: 'サイト', fSide: '攻守',
    atk: '攻撃', def: '防衛', lk_smoke: 'スモーク', lk_flash: 'フラッシュ', lk_molly: 'ダメージ', lk_recon: '偵察', lk_setup: '設置',
    ctx_dup: '複製', ctx_flipH: '左右反転', ctx_flipV: '上下反転', ctx_rot: '90° 回転', ctx_rot0: '回転をリセット', ctx_big: '範囲を拡大', ctx_small: '範囲を縮小',
    ctx_label: 'ラベルを追加…', ctx_save: 'Lineup として保存…', ctx_tint: '色', ctx_front: '最前面へ', ctx_fwd: '前面へ', ctx_bwd: '背面へ', ctx_back: '最背面へ', ctx_del: '削除', langDone: '言語を切り替えました', luJump: 'このマップの{a}の Lineup {n} 件',
    boardHint: 'エージェントを選んで、マップをクリックで配置', boardHintTpl: 'テンプレートから始める',
    lineupHint: '複数オブジェクトを選択 → 右クリック「Lineupとして保存」',
    loading: '読み込み中…',
    tip1: '左のエージェントをマップにドラッグ',
    tip2: 'エージェント選択 → 右側に5つのアビリティ',
    tip3: '矢印 / 円 / 矩形 ツール — マップでドラッグ描画',
    tip4: 'テキスト — クリックで配置、ダブルクリックで編集',
    tip5: '空白ドラッグ = 範囲選択、⌘A 全選、⌘Z 取消、Del 削除',
    tip6: 'ラウンド切替 — トークン自動スライド + 軌跡破線',
    tip7: '右クリック — 複製 / 反転 / 階層メニュー',
    hm_title: 'ショートカット & ガイド',
    hm_tools: 'ツール', hm_edit: '選択 & 編集', hm_rounds: 'ラウンド',
    hm_drag: 'ドラッグ', hm_role: 'ロールカラー', hm_data: 'データ',
  },
  'ko-KR': {
    brandSuffix: '전술 보드',
    agents: '요원', weapons: '무기', markers: '마커',
    all: '전체', duelist: '결투가', initiator: '척후대', sentinel: '감시자', controller: '전략가',
    abilities: '스킬', lineupLib: 'Lineup', tips: '팁', selectedDetails: '선택 정보',
    roundLabel: '라운드', play: '재생', stop: '정지', record: '녹화', newRound: '새 라운드',
    aimHere: '연습', sand: '입체', sandNote: '높낮이는 평면도의 명암으로 추정한 값이며 실측이 아닙니다 · 드래그 회전, 휠이나 두 손가락으로 확대',
    objects: '개', saved: '저장됨', unsaved: '미저장', saveFail: '저장 실패',
    save: '저장', saveTactic: '전술 저장', loadTactic: '전술 불러오기', share: '공유', templates: '템플릿', cloud: '동기화', community: '커뮤니티', crosshair: '크로스헤어', folderSync: '로컬', playbooks: 'Playbook',
    ch_title: '크로스헤어 DB', ch_import: '코드 가져오기', ch_presets: '프로 선수 프리셋', ch_saved: '내 컬렉션',
    ch_preview: '미리보기', ch_copy: '코드 복사', ch_png: 'PNG 내보내기', ch_share: '공유', ch_board: '보드 미리보기',
    ch_tip: '게임 내: 설정 → 크로스헤어 → 상단 「내보내기」 코드를 여기에 붙여넣기',
    ch_empty: '아직 저장 없음, 코드 붙이고 저장 클릭',
    ch_editor: '에디터 · 조정', ch_color: '색상',
    ch_outline: '윤곽선', ch_dot: '중심점', ch_inner: '내부 라인', ch_outer: '외부 라인',
    ch_reset: '기본값',
    guide: '공략', guide_title: '공략 센터',
    g_callouts: '맵 콜아웃', g_agents: '요원', g_weapons: '무기',
    g_ranks: '랭크', g_terms: '용어', g_errors: '오류 코드',
    g_source: '중국어 원본 · 3DM 헌정',
    customMap: '커스텀 맵', layers: '레이어',
    layers_title: '레이어 표시',
    layer_agent: '요원', layer_ability: '스킬', layer_weapon: '무기',
    layer_marker: '마커', layer_draw: '그리기 (화살표/도형/펜)',
    layer_text: '텍스트', layer_trail: '궤적',
    layers_allon: '모두 표시', layers_alloff: '모두 숨김',
    skins: '스킨', skins_title: '스킨 라이브러리',
    skins_weapon: '무기', skins_tier: '등급',
    skin_levels: '레벨', skin_chromas: '크로마',
    shop: '상점', shop_title: '데일리 상점 (시뮬레이션)',
    shop_reroll: '리롤', shop_tip: '클라이언트 시뮬레이션 — 게임 내 구매 불가',
    stats: '통계', stats_title: '개인 통계',
    tools: '도구', tools_title: '도구 모음', demo: '데모', spike: '스파이크', grid: '격자',
    t_stats: '통계', t_timer: '타이머', t_rr: 'RR 계산', t_econ: '경제', t_compare: '비교', t_heat: '히트맵', t_daily: '데일리',
    updateAvail: '새 버전 발견, 클릭하여 새로고침', refresh: '새로고침',
    callouts: 'CALLOUTS', size: '크기',
    abilityHint: '맵에서 요원 선택 후 스킬 아이콘 드래그',
    askAi: 'AI 코치에게 묻기', luSearch: '요원, 스킬, 위치, 제목', fKind: '종류', fSite: '사이트', fSide: '공수',
    atk: '공격', def: '수비', lk_smoke: '연막', lk_flash: '섬광', lk_molly: '피해', lk_recon: '정찰', lk_setup: '설치',
    ctx_dup: '복제', ctx_flipH: '좌우 반전', ctx_flipV: '상하 반전', ctx_rot: '90° 회전', ctx_rot0: '회전 초기화', ctx_big: '범위 확대', ctx_small: '범위 축소',
    ctx_label: '라벨 추가…', ctx_save: 'Lineup으로 저장…', ctx_tint: '색상', ctx_front: '맨 앞으로', ctx_fwd: '앞으로', ctx_bwd: '뒤로', ctx_back: '맨 뒤로', ctx_del: '삭제', langDone: '언어를 바꿨습니다', luJump: '이 맵의 {a} Lineup {n}개',
    boardHint: '요원을 누른 뒤 맵을 누르면 배치됩니다', boardHintTpl: '템플릿으로 시작',
    lineupHint: '여러 객체 선택 → 우클릭 "Lineup으로 저장"',
    loading: '로딩 중…',
    tip1: '왼쪽 요원을 맵으로 드래그',
    tip2: '요원 선택 → 오른쪽에 스킬 5개',
    tip3: '화살표 / 원 / 사각형 — 맵에서 드래그하여 그리기',
    tip4: '텍스트 — 클릭 배치, 더블클릭 편집',
    tip5: '빈 영역 드래그 = 다중 선택, ⌘A 전체, ⌘Z 실행취소',
    tip6: '라운드 전환 시 토큰 자동 슬라이드 + 점선 흔적',
    tip7: '우클릭 = 복제 / 뒤집기 / 계층 메뉴',
    hm_title: '단축키 & 가이드',
    hm_tools: '도구', hm_edit: '선택 & 편집', hm_rounds: '라운드',
    hm_drag: '드래그', hm_role: '역할 색상', hm_data: '데이터',
  },
  'vi-VN': {
    brandSuffix: 'Bảng chiến thuật',
    agents: 'Đặc vụ', weapons: 'Vũ khí', markers: 'Đánh dấu',
    all: 'Tất cả', duelist: 'Tay đấu', initiator: 'Mở đường', sentinel: 'Trinh sát', controller: 'Kiểm soát',
    abilities: 'Kỹ năng', lineupLib: 'Lineup', tips: 'Mẹo', selectedDetails: 'Chi tiết',
    roundLabel: 'Vòng', play: 'Chạy', stop: 'Dừng', record: 'Quay', newRound: 'Vòng mới',
    aimHere: 'Luyện', sand: 'Sa bàn', sandNote: 'Độ cao ước lượng theo sắc độ bản đồ, không phải đo thực tế · Kéo để xoay, cuộn hoặc chụm hai ngón để phóng to',
    objects: 'đối tượng', saved: 'Đã lưu', unsaved: 'Chưa lưu', saveFail: 'Lưu thất bại',
    save: 'Lưu', saveTactic: 'Lưu chiến thuật', loadTactic: 'Mở chiến thuật', share: 'Chia sẻ', templates: 'Mẫu', cloud: 'Đồng bộ', community: 'Cộng đồng', crosshair: 'Crosshair', folderSync: 'Cục bộ', playbooks: 'Playbook',
    ch_title: 'Thư viện Crosshair', ch_import: 'Nhập code', ch_presets: 'Cài đặt Pro', ch_saved: 'Bộ sưu tập',
    ch_preview: 'Xem trước', ch_copy: 'Sao chép code', ch_png: 'Xuất PNG', ch_share: 'Chia sẻ', ch_board: 'Xem trên bảng',
    ch_tip: 'Trong game: Cài đặt → Crosshair → "Xuất" ở trên đầu, dán code vào đây',
    ch_empty: 'Chưa có, dán code và nhấn Lưu',
    ch_editor: 'Trình chỉnh sửa', ch_color: 'Màu',
    ch_outline: 'Viền', ch_dot: 'Chấm giữa', ch_inner: 'Vạch trong', ch_outer: 'Vạch ngoài',
    ch_reset: 'Mặc định',
    guide: 'Hướng dẫn', guide_title: 'Trung tâm hướng dẫn',
    g_callouts: 'Tên khu vực', g_agents: 'Đặc vụ', g_weapons: 'Vũ khí',
    g_ranks: 'Cấp bậc', g_terms: 'Thuật ngữ', g_errors: 'Mã lỗi',
    g_source: 'Hướng dẫn gốc tiếng Trung · cảm hứng từ 3DM',
    customMap: 'Bản đồ tùy chỉnh', layers: 'Lớp',
    layers_title: 'Hiển thị các lớp',
    layer_agent: 'Đặc vụ', layer_ability: 'Kỹ năng', layer_weapon: 'Vũ khí',
    layer_marker: 'Đánh dấu', layer_draw: 'Vẽ (mũi tên/hình/bút)',
    layer_text: 'Văn bản', layer_trail: 'Dấu vết',
    layers_allon: 'Hiện tất cả', layers_alloff: 'Ẩn tất cả',
    skins: 'Skin', skins_title: 'Thư viện Skin',
    skins_weapon: 'Vũ khí', skins_tier: 'Cấp',
    skin_levels: 'Cấp độ', skin_chromas: 'Biến thể',
    shop: 'Cửa hàng', shop_title: 'Cửa hàng hằng ngày (mô phỏng)',
    shop_reroll: 'Quay lại', shop_tip: 'Chỉ mô phỏng phía client — không mua được trong game',
    stats: 'Thống kê', stats_title: 'Thống kê cá nhân',
    tools: 'Công cụ', tools_title: 'Bộ công cụ', demo: 'Demo', spike: 'Spike', grid: 'Lưới',
    t_stats: 'Thống kê', t_timer: 'Hẹn giờ', t_rr: 'Tính RR', t_econ: 'Kinh tế', t_compare: 'So sánh', t_heat: 'Heatmap', t_daily: 'Hằng ngày',
    updateAvail: 'Có phiên bản mới, nhấp để làm mới', refresh: 'Làm mới',
    callouts: 'CALLOUTS', size: 'Cỡ',
    abilityHint: 'Chọn đặc vụ trên bảng, sau đó kéo biểu tượng kỹ năng',
    askAi: 'Hỏi HLV AI', luSearch: 'Đặc vụ, kỹ năng, vị trí', fKind: 'Loại', fSite: 'Điểm', fSide: 'Phe',
    atk: 'Tấn công', def: 'Phòng thủ', lk_smoke: 'Khói', lk_flash: 'Chớp sáng', lk_molly: 'Sát thương', lk_recon: 'Trinh sát', lk_setup: 'Bố trí',
    ctx_dup: 'Nhân đôi', ctx_flipH: 'Lật ngang', ctx_flipV: 'Lật dọc', ctx_rot: 'Xoay 90°', ctx_rot0: 'Đặt lại góc xoay', ctx_big: 'Phóng to vùng', ctx_small: 'Thu nhỏ vùng',
    ctx_label: 'Thêm nhãn…', ctx_save: 'Lưu thành Lineup…', ctx_tint: 'Màu', ctx_front: 'Lên trên cùng', ctx_fwd: 'Lên một lớp', ctx_bwd: 'Xuống một lớp', ctx_back: 'Xuống dưới cùng', ctx_del: 'Xóa', langDone: 'Đã đổi ngôn ngữ', luJump: '{n} lineup của {a} trên bản đồ này',
    boardHint: 'Chạm vào đặc vụ, rồi chạm vào bản đồ để đặt', boardHintTpl: 'Bắt đầu từ mẫu',
    lineupHint: 'Chọn nhiều đối tượng → chuột phải "Lưu thành Lineup"',
    loading: 'Đang tải…',
    tip1: 'Kéo đặc vụ từ panel trái lên bảng',
    tip2: 'Chọn đặc vụ → 5 kỹ năng hiện bên phải',
    tip3: 'Mũi tên / Tròn / Vuông — kéo trên bảng để vẽ',
    tip4: 'Text — click đặt, double-click sửa',
    tip5: 'Kéo vùng trống = chọn nhiều, ⌘A tất cả, ⌘Z undo',
    tip6: 'Đổi vòng — token tự trượt + để lại dấu chấm',
    tip7: 'Chuột phải = sao chép / lật / lớp menu',
    hm_title: 'Phím tắt & Hướng dẫn',
    hm_tools: 'Công cụ', hm_edit: 'Chọn & Sửa', hm_rounds: 'Vòng',
    hm_drag: 'Kéo thả', hm_role: 'Màu vai trò', hm_data: 'Dữ liệu',
  },
};
function t(key) {
  return (I18N[state.lang] && I18N[state.lang][key]) || I18N['zh-CN'][key] || key;
}
function applyUILang() {
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    el.textContent = t(key);
  });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  document.documentElement.lang = state.lang;
}
function newUid() {
  return (crypto.randomUUID && crypto.randomUUID()) ||
    (Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10));
}

const state = {
  maps: [],
  agents: [],
  weapons: [],
  sizeMultiplier: 1,
  lang: 'zh-CN',
  currentMapId: null,
  currentMapName: null,
  currentMap: null,
  currentTool: 'select',
  drawing: null,
  undoStack: [],
  redoStack: [],
  restoring: false,
  rounds: [],
  currentRoundIndex: 0,
  calloutsVisible: true,
};

let canvas;
let _pendingAgents = 0;  // 等 fromURL 异步加进 canvas 的 agent 数

// 战术标记(lucide 风格 SVG path)
const MARKERS = [
  { key: 'spotted', label: '视野', color: '#fbbf24',
    icon: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>' },
  { key: 'dead', label: '死位', color: '#ef4444',
    icon: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>' },
  { key: 'danger', label: '危险', color: '#f97316',
    icon: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>' },
  { key: 'unknown', label: '不明', color: '#94a3b8',
    icon: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>' },
  { key: 'target', label: '目标', color: '#a78bfa',
    icon: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>' },
  { key: 'plant', label: '包点', color: '#dc2626',
    icon: '<circle cx="11" cy="13" r="9"/><path d="M14.35 4.65 16.3 2.7a2.41 2.41 0 0 1 3.4 0l1.6 1.6a2.4 2.4 0 0 1 0 3.4l-1.95 1.95"/><path d="m22 2-1.5 1.5"/>' },
  { key: 'star', label: '重点', color: '#fbbf24',
    icon: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>' },
  { key: 'pin', label: '集合', color: '#10b981',
    icon: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>' },
];

function markerSVG(m) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="72" height="72">
    <circle cx="16" cy="16" r="15" fill="${m.color}" stroke="rgba(0,0,0,0.55)" stroke-width="1.2"/>
    <g transform="translate(8 8) scale(0.6667)" fill="none" stroke="#0a0e14" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">
      ${m.icon}
    </g>
  </svg>`;
}
function markerDataURL(m) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markerSVG(m));
}

// ================= INIT =================
async function init() {
  try {
    const [mapsData, agentsData, weaponsData, zhData] = await Promise.all([
      fetch(`${ASSETS}/data/maps.json`).then(r => r.json()),
      fetch(`${ASSETS}/data/agents.json`).then(r => r.json()),
      fetch(`${ASSETS}/data/weapons.json`).then(r => r.json()),
      // 中文名和皮肤等级随站带一份。以前开机要等 valorant-api.com 回话:它一卡住,整个画板就停在「载入中」;
      // 它回得来,第一次打开也会先闪一秒英文名。开机这一步别再等任何别人家的接口。
      fetch(`${ASSETS}/data/zh.json`).then(r => r.json()).catch(() => ({})),
    ]);
    state.zhData = zhData;
    state.contentTiers = {};
    (zhData.tiers || []).forEach(t => { state.contentTiers[t.uuid] = t; });
    mapsData.data.forEach(m => { if (!m.xMultiplier) m.callouts = null; });      // District、Kasbah、Drift 的换算系数全是 0:报点会全堆在左上角一个点上,当没有报点
    state.maps = mapsData.data
      .filter(m => m.displayIcon)
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
    // 把用户上传的自定义图拼进 state.maps(放在官方图后面)
    state.maps = state.maps.concat(loadCustomMaps());
    state.agents = agentsData.data
      .filter(a => a.isPlayableCharacter)
      .sort((a, b) => {
        // 按 role 分组(决斗 → 先锋 → 哨位 → 控场),组内字母序
        const order = { Duelist: 0, Initiator: 1, Sentinel: 2, Controller: 3 };
        const ra = order[roleOf(a)] != null ? order[roleOf(a)] : 9;
        const rb = order[roleOf(b)] != null ? order[roleOf(b)] : 9;
        if (ra !== rb) return ra - rb;
        return a.displayName.localeCompare(b.displayName);
      });
    state.weapons = weaponsData.data.filter(w => w.displayIcon);

    applyEmbedMode();  // v81: 嵌入模式显示 badge + 关闭引导 modal
    initCanvas();
    setupZoomPan();    // v82: 双指捏合缩放 + Ctrl/⌘+wheel + 中键 pan + 双击 reset
    buildMapSelect();
    buildAgentGrid();
    buildWeaponList();
    buildMarkerList();
    setupPaletteTabs();
    setupRoleFilter();
    setupToolbar();
    setupExport();
    setupKeys();
    setupDnD();
    setupRounds();
    setupCalloutsToggle();
    setupSizeSlider();
    setupHelpModal();
    setupLineupFilter();
    setupLineupIO();
    setupLangSelect();
    setupTemplates();
    setupCloudSync();
    setupCommunity();
    setupCrosshair();
    setupGuide();
    setupCustomMap();
    setupLayersPanel();
    setupSkins();
    setupShop();
    setupStats();
    setupDemoMode();
    setupSpikeTimer();
    setupFolderSync();
    setupGlobalDrop();
    setupHeaderMenus();
    setupCmdk();
    setupSnapGrid();
    setupCoordOverlay();
    setupPlaybooks();
    setupWelcome();
    setupFloatingAi();  // v89: 浮动 AI 教练 fab + chat panel(核心入口)
    // cheatsheet 关闭按钮
    const csClose = document.getElementById('cheatsheetClose');
    if (csClose) csClose.addEventListener('click', () => document.getElementById('cheatsheet').classList.add('hidden'));
    document.getElementById('agentCount').textContent = state.agents.length;
    document.getElementById('weaponCount').textContent = state.weapons.length;

    state.rounds = [{ id: 1, name: '第 1 步', snapshot: null }];
    state.currentRoundIndex = 0;
    refreshRoundsUI();
    setupContextMenu();

    const want = mapFromHash(), restored = await tryRestore();
    if (!restored) loadMap((want || state.maps[0]).uuid);
    else if (want && want.uuid !== state.currentMapId) { keepTactic(); switchMap(want.uuid); }
    if (loadLangPref() === 'zh-CN') applyLocalizedData(zhData);   // 揭开遮罩之前就换成中文
    document.getElementById('loading').classList.add('hidden');
    // 等 layout 完全 settle 后再补一次重测(grid 第一次 reflow 时尺寸可能不准)
    requestAnimationFrame(() => requestAnimationFrame(rebackgroundIfResized));
    // 读取 localStorage 中保存的语言偏好
    state.lang = loadLangPref();
    const langSel = document.getElementById('langSelect');
    if (langSel) langSel.value = state.lang;
    // 不管 lang 是啥都先把 UI 字符串切一次(en-US 不 fetch 资源,但 UI 翻译要应用)
    applyUILang();
    setupRoleFilter();  // 重渲染 chip 文本
    tryCrosshairFromHash();  // URL hash 带 ch= 时自动打开准星 modal
    updateObjCount();
    setSaveStatus(localStorage.getItem(STORAGE_KEY) ? 'ok' : 'idle');
    // 立即用 cache + 后台 refresh(en-US 自动早退)
    fetchAndMergeLocalizedNames(state.lang);
    // 画板能用了,才去下那两份大的(点位库 3 MB,到了把右栏补上;皮肤 3.6 MB)。最后才装离线缓存(boot.js 等着这个信号):
    // 它会把同样的文件再要一遍,早装就是和画板抢网速 —— 网慢的时候,以前要空等十几秒才看得到地图
    loadPublicLineupSeed().then(() => refreshLineupList()).then(loadSkins).catch(() => {}).then(() => dispatchEvent(new Event('boardready')));
  } catch (err) {
    document.getElementById('loading').textContent = '载入失败：' + err.message;
    console.error(err);
  }
}

// ================= CANVAS =================
function initCanvas() {
  // 选中框:一律白色细线、白色小圆点。颜色只留给战术本身 —— 棋子那圈位置色已经够说明它是谁了。
  Object.assign(fabric.Object.prototype, {
    borderColor: 'rgba(255, 255, 255, 0.8)', cornerColor: '#fff', cornerStrokeColor: 'rgba(10, 14, 20, 0.55)',
    cornerStyle: 'circle', cornerSize: 9, transparentCorners: false, borderScaleFactor: 1.25, padding: 3,
  });
  canvas = new fabric.Canvas('canvas', {
    backgroundColor: '#0a0e14',
    selection: true,
    preserveObjectStacking: true,
    selectionColor: 'rgba(255, 255, 255, 0.08)',
    selectionBorderColor: 'rgba(255, 255, 255, 0.7)',
    selectionLineWidth: 1,
  });
  sizeCanvasToWrap();
  window.addEventListener('resize', rebackgroundIfResized);
  // 显卡重置过(电脑睡醒、切显卡、手机把浏览器放后台太久),画布全空了,高清屏的两倍缩放也清零:等它们都回来,重染地图、丢掉每个棋子的缓存、按原来的大小重画
  let lost = 0;
  canvas.lowerCanvasEl.addEventListener('contextrestored', () => {
    clearTimeout(lost);
    lost = setTimeout(() => {
      fabric.filterBackend = null;   // 染色用的那块也没了,applyFilters 会另起一块
      const redo = o => { if (o.filters && o.filters.length) o.applyFilters(); o._removeCacheCanvas(); (o._objects || []).forEach(redo); };
      [canvas.backgroundImage, ...canvas.getObjects()].filter(Boolean).forEach(redo);
      canvas.setDimensions({ width: canvas.getWidth(), height: canvas.getHeight() }, { backstoreOnly: true });
      if (_crosshairOverlayOn) redrawCrosshairOverlayClean();
    }, 200);
  });
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => rebackgroundIfResized())
      .observe(document.getElementById('canvasWrap'));
  }

  canvas.on('object:added', recordState);
  canvas.on('object:modified', recordState);
  canvas.on('object:removed', recordState);
  canvas.on('object:added', updateObjCount);
  canvas.on('object:added', e => maybeHideForLayer(e.target));
  canvas.on('object:removed', updateObjCount);
  canvas.on('object:modified', checkOutOfBoundsRemoval);
  canvas.on('selection:created', onSelection);
  canvas.on('selection:updated', onSelection);
  canvas.on('selection:cleared', () => { updateAbilityPanel(null); updateSelectionInfo(null); });
  canvas.on('mouse:down', onMouseDown);
  canvas.on('mouse:move', onMouseMove);
  canvas.on('mouse:up', onMouseUp);
  canvas.on('mouse:over', onCanvasHoverIn);
  canvas.on('mouse:out', onCanvasHoverOut);
  canvas.on('mouse:move', onCanvasTooltipFollow);
  // v101: token 拖动后箭头跟动
  canvas.on('object:modified', e => {
    if (e && e.target && typeof updateBoundArrows === 'function') updateBoundArrows(e.target);
  });
  // v105: 加 agent 时自动阵容提示(debounce 800ms)
  canvas.on('object:added', e => {
    if (state.restoring) return;
    if (!e || !e.target || !e.target.data || e.target.data.type !== 'agent') return;
    scheduleAutoTeamHint();
  });
}

// ====== v82 📱 双指捏合缩放 + 画布平移(Google Maps 风格)======
const SNAP_SIZE = 20;   // 网格对齐的格子(画板坐标)
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 4.0;

function setupZoomPan() {
  if (!canvas) return;
  const upper = canvas.upperCanvasEl;

  // 桌面端:Ctrl/⌘ + 滚轮 = zoom 围绕鼠标点
  upper.addEventListener('wheel', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * 0.01);
    zoomAtPoint(e.offsetX * boardK(), e.offsetY * boardK(), factor);
  }, { passive: false });

  // 桌面端:中键 / Alt+左键 拖拽 = pan
  let panning = false;
  let panLast = null;
  let savedSelection = true;
  upper.addEventListener('mousedown', e => {
    const middle = e.button === 1;
    const altLeft = e.button === 0 && e.altKey;
    if (!middle && !altLeft) return;
    e.preventDefault();
    panning = true;
    panLast = { x: e.clientX, y: e.clientY };
    savedSelection = canvas.selection !== false;
    canvas.selection = false;
    canvas.discardActiveObject();
    upper.style.cursor = 'grabbing';
  });
  window.addEventListener('mousemove', e => {
    if (!panning) return;
    panBy(e.clientX - panLast.x, e.clientY - panLast.y);
    panLast = { x: e.clientX, y: e.clientY };
  });
  window.addEventListener('mouseup', () => {
    if (!panning) return;
    panning = false;
    canvas.selection = savedSelection;
    upper.style.cursor = '';
  });

  // 移动端:双指 pinch zoom + pan(围绕双指中心)
  let pinch = null;
  upper.addEventListener('touchstart', e => {
    if (e.touches.length !== 2) return;
    e.preventDefault();
    pinch = {
      dist: touchPairDistance(e.touches),
      center: touchPairCenter(e.touches, upper),
    };
    canvas.selection = false;
    canvas.discardActiveObject();
  }, { passive: false });
  upper.addEventListener('touchmove', e => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    const dist = touchPairDistance(e.touches);
    const center = touchPairCenter(e.touches, upper);
    zoomAtPoint(pinch.center.x * boardK(), pinch.center.y * boardK(), dist / pinch.dist);
    panBy(center.x - pinch.center.x, center.y - pinch.center.y);
    pinch.dist = dist;
    pinch.center = center;
  }, { passive: false });
  const endPinch = (e) => {
    if (!pinch) return;
    if (!e.touches || e.touches.length < 2) {
      pinch = null;
      canvas.selection = true;
    }
  };
  upper.addEventListener('touchend', endPinch);
  upper.addEventListener('touchcancel', endPinch);

  // 双击空白处 = reset 视图
  upper.addEventListener('dblclick', e => {
    if (canvas.findTarget(e)) return;
    if (Math.abs(canvas.getZoom() - 1) < 0.02 &&
        Math.abs((canvas.viewportTransform || [])[4] || 0) < 1 &&
        Math.abs((canvas.viewportTransform || [])[5] || 0) < 1) return;
    resetView();
  });

  // zoom indicator 点击 = reset
  const ind = document.getElementById('zoomIndicator');
  if (ind) ind.addEventListener('click', resetView);
}

function zoomAtPoint(x, y, factor) {
  const cur = canvas.getZoom();
  const next = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, cur * factor));
  if (Math.abs(next - cur) < 1e-4) return;
  canvas.zoomToPoint({ x, y }, next);
  updateZoomIndicator();
}
function panBy(dx, dy) {
  const vpt = canvas.viewportTransform, k = boardK();
  vpt[4] += dx * k;
  vpt[5] += dy * k;
  canvas.requestRenderAll();
}
function resetView() {
  canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
  canvas.requestRenderAll();
  updateZoomIndicator();
  showToast('视图已复位');
}
function touchPairDistance(touches) {
  return Math.hypot(
    touches[0].clientX - touches[1].clientX,
    touches[0].clientY - touches[1].clientY
  );
}
function touchPairCenter(touches, el) {
  const r = el.getBoundingClientRect();
  return {
    x: (touches[0].clientX + touches[1].clientX) / 2 - r.left,
    y: (touches[0].clientY + touches[1].clientY) / 2 - r.top,
  };
}
function updateZoomIndicator() {
  const ind = document.getElementById('zoomIndicator');
  if (!ind) return;
  const z = canvas.getZoom();
  if (Math.abs(z - 1) < 0.02) {
    ind.classList.add('hidden');
  } else {
    ind.classList.remove('hidden');
    ind.textContent = `${Math.round(z * 100)}%`;
  }
}

function tooltipLabelFor(o) {
  if (!o || !o.data) return null;
  const d = o.data;
  if (d.type === 'agent') {
    const a = state.agents.find(x => x.uuid === d.agentId);
    return a ? `${nameOf(a)}${d.num ? ' · ' + d.num : ''}` : 'Agent';
  }
  if (d.type === 'ability') {
    const a = state.agents.find(x => x.uuid === d.agentId);
    const ab = a && a.abilities.find(b => b.slot === d.abilitySlot);
    if (a && ab) return `${nameOf(ab)}(${nameOf(a)})`;
    return 'Ability';
  }
  if (d.type === 'weapon') {
    const w = state.weapons.find(x => x.uuid === d.weaponId);
    return w ? nameOf(w) : 'Weapon';
  }
  if (d.type === 'marker') return d.markerLabel || 'Marker';
  if (d.type === 'arrow') return null;
  if (d.type === 'text') return null;
  return null;
}

function onCanvasHoverIn(e) {
  const label = tooltipLabelFor(e.target);
  const tip = document.getElementById('canvasTooltip');
  if (!tip || !label) { if (tip) tip.classList.add('hidden'); return; }
  tip.textContent = label;
  tip.classList.remove('hidden');
}

function onCanvasHoverOut() {
  const tip = document.getElementById('canvasTooltip');
  if (tip) tip.classList.add('hidden');
}

function onCanvasTooltipFollow(e) {
  const tip = document.getElementById('canvasTooltip');
  if (!tip || tip.classList.contains('hidden')) return;
  const ev = e.e;
  tip.style.left = (ev.clientX + 14) + 'px';
  tip.style.top = (ev.clientY + 14) + 'px';
}

// 画板有两个边长:
//   逻辑边长 —— 战术存档按它的坐标记,所以「窗口多大 → 画板多大」这条对应关系不能改,一直用最早的公式(两侧 232 + 252、上下 140、四周 40)。
//   看到的边长 —— 手机、平板竖屏、演示、嵌入时版面能给多大就铺多大:用 CSS 放大,再按放大倍数提高分辨率,字和头像照样清楚。
//                版面想放大时在 #canvasWrap 上写 --board-fit(四周留几像素),电脑宽度不写,两个边长就是同一个数。
let _boardView = 0;
function boardSide() {
  const r = document.documentElement.getBoundingClientRect();
  const embed = document.documentElement.getAttribute('data-embed') === '1';
  return Math.max(320, Math.min(r.width - (embed ? 0 : 484), r.height - (embed ? 56 : 140)) - 40);
}
// 屏幕上的 1px 是画板坐标的多少
const boardK = () => canvas.getWidth() / (canvas.upperCanvasEl.getBoundingClientRect().width || canvas.getWidth());

function scaleOnBoard(o, k) {
  o.left *= k; o.top *= k;
  o.scaleX = (o.scaleX == null ? 1 : o.scaleX) * k;
  o.scaleY = (o.scaleY == null ? 1 : o.scaleY) * k;
}
// 别的窗口大小下存的战术:快照里的底图是居中放的,它的 left 正好是当时画板边长的一半,靠它换算到现在的画板上。
// 以前不换算:分享出去的战术换个窗口大小打开,棋子就和地图对不上,小窗口里整个落在图外。存档格式没有变。
function fitSnapshot(parsed) {
  const bg = parsed && parsed.backgroundImage;
  const k = bg && bg.originX === 'center' && bg.left > 0 ? canvas.getWidth() / (bg.left * 2) : 1;
  if (Math.abs(k - 1) > 0.002) (parsed.objects || []).forEach(o => scaleOnBoard(o, k));
  return parsed;
}

function sizeCanvasToWrap() {
  const wrap = document.getElementById('canvasWrap');
  const side = boardSide(), prev = canvas.getWidth(), first = !_boardView;
  const fit = getComputedStyle(wrap).getPropertyValue('--board-fit').trim();
  const r = wrap.getBoundingClientRect();
  const view = fit ? Math.max(120, Math.floor(Math.min(r.width, r.height) - 2 * parseFloat(fit))) : side;
  if (!first && side === prev && view === _boardView) return false;
  _boardView = view;
  const zoom = view / side;
  fabric.devicePixelRatio = Math.min((window.devicePixelRatio || 1) * zoom, 3400 / side);
  // 窗口大小变了,画板上的东西跟着地图一起缩放(以前只有地图变,棋子留在原来的像素上)
  if (!first && side !== prev) {
    canvas.discardActiveObject();
    canvas.getObjects().forEach(o => { if (!o.data || o.data.type !== 'callout') scaleOnBoard(o, side / prev); });
  }
  canvas.setDimensions({ width: side, height: side });
  if (view !== side) canvas.setDimensions({ width: view + 'px', height: view + 'px' }, { cssOnly: true });
  canvas.wrapperEl.style.setProperty('--cell', SNAP_SIZE * zoom + 'px');
  canvas.getObjects().forEach(o => o.setCoords());
  canvas.requestRenderAll();
  return true;
}

function rebackgroundIfResized() {
  if (!sizeCanvasToWrap()) return;
  if (!canvas.backgroundImage || !state.currentMap) return;
  // 重新 fit background 到新尺寸,并重画 callouts
  const img = canvas.backgroundImage;
  // 重新计算 scale
  img.scaleX = 1; img.scaleY = 1;
  setBackground(img);
  clearCallouts();
  if (state.calloutsVisible) applyCallouts(state.currentMap, canvas.backgroundImage);
}

// ================= MAP =================
const CUSTOM_MAPS_KEY = 'valoplant-custom-maps-v1';

// 每张地图一束自己的光:整个窗口的底光、选图页的卡片都用这两个颜色。照着游戏里那张图的主色调配的
const MAP_LIGHT = {
  Ascent: ['#8d74c4', '#c96a60'], Split: ['#3f7d8c', '#62a077'], Fracture: ['#43869a', '#7a9a52'], Bind: ['#c29262', '#96604a'],
  Breeze: ['#62b6dc', '#5ea583'], District: ['#cb604c', '#7faeac'], Kasbah: ['#5a7cab', '#ab926a'], Drift: ['#b87b45', '#76b5e2'],
  Glitch: ['#6fa8f4', '#da8ac3'], Piazza: ['#9e8ad2', '#cd8fa1'], Abyss: ['#3f7fb6', '#c79150'], Lotus: ['#6fae9f', '#db7f9f'],
  Sunset: ['#e68f60', '#a670ae'], Pearl: ['#22a8bd', '#43c3b2'], Summit: ['#2ca695', '#bfa05e'], Icebox: ['#638ae6', '#d6804e'],
  Corrode: ['#c0765e', '#9372be'], Haven: ['#438279', '#cd6042'],
};
const mapLight = m => (m && MAP_LIGHT[m.displayName]) || ['#6a74c9', '#b07a62'];   // 自己上传的图:靛蓝 + 陶土
const mapImg = m => m.isCustom ? m.dataUrl : `${ASSETS}/maps/${SAFE(m.displayName)}_displayIcon.png`;

// 去本机的练枪场练当前这张图。练枪场只跑在自己电脑上,所以按钮只在本机打开时现加,网上那份的页面里没有它。自己上传的图没有靶场,不显示
const AIM_URL = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? 'http://127.0.0.1:8863/aim?map=' : '';
function paintAimLink(m) {
  if (!AIM_URL) return;
  let a = document.getElementById('aimBtn');
  if (!a) {
    a = Object.assign(document.createElement('a'), { id: 'aimBtn', innerHTML: `${ic('crosshair')}<span class="lbl" data-i18n="aimHere">${t('aimHere')}</span>` });
    a.dataset.tip = '去练枪场练这张图';
    document.getElementById('mapBtn').after(a);
  }
  a.hidden = !!m.isCustom;
  a.href = AIM_URL + encodeURIComponent(m.displayName);
}
// 顶栏那颗地图按钮、窗口底光,跟着当前地图走
function paintCurrentMap() {
  const m = state.currentMap;
  if (!m) return;
  const name = document.getElementById('mapBtnName');
  if (name) name.textContent = nameOf(m);
  paintAimLink(m);
  const [a, b] = mapLight(m);
  const amb = document.querySelector('.ambient');
  amb.style.setProperty('--amb-a', a);
  amb.style.setProperty('--amb-b', b);
}

function loadCustomMaps() {
  try {
    const raw = localStorage.getItem(CUSTOM_MAPS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return arr.map(m => ({ ...m, isCustom: true }));
  } catch { return []; }
}
function saveCustomMaps(list) {
  try {
    // 不保存 isCustom 标志(load 时自动加)
    const slim = list.map(({ isCustom, ...rest }) => rest);
    localStorage.setItem(CUSTOM_MAPS_KEY, JSON.stringify(slim));
  } catch (e) { console.warn('custom maps save failed', e); }
}

function buildMapSelect() {
  const sel = document.getElementById('mapSelect');
  sel.innerHTML = '';  // 清空,init 时初次构建 + 添加 / 删除自定义图后会重建
  // 原版 17 张图
  state.maps.forEach(m => {
    if (m.isCustom) return;  // 自定义图分开渲染
    const opt = document.createElement('option');
    opt.value = m.uuid;
    opt.textContent = nameOf(m);
    sel.appendChild(opt);
  });
  // 自定义图分隔 + 加 [自定义] 后缀
  const customs = state.maps.filter(m => m.isCustom);
  if (customs.length > 0) {
    const sep = document.createElement('option');
    sep.disabled = true;
    sep.textContent = '──── 自定义图 ────';
    sel.appendChild(sep);
    customs.forEach(m => {
      const opt = document.createElement('option');
      opt.value = m.uuid;
      opt.textContent = `${m.displayName}  [自定义]`;
      opt.className = 'custom-map';
      sel.appendChild(opt);
    });
  }
  if (state.currentMapId) sel.value = state.currentMapId;
  if (sel.dataset.bound) return;  // 避免重复绑定 change
  sel.dataset.bound = '1';
  sel.addEventListener('change', e => switchMap(e.target.value));
}

const roundsHaveContent = rounds => rounds.some(r => { try { return JSON.parse(r.snapshot).objects.length > 0; } catch { return false; } });

// 记下整套战术(地图、每个回合)现在的样子,返回「回到这个样子」。换地图、AI 改画板的撤销都用它
function tacticUndo() {
  commitCurrentRound();
  const mapId = state.currentMapId, rounds = structuredClone(state.rounds), index = state.currentRoundIndex;
  return () => {
    state.rounds = structuredClone(rounds);
    state.currentRoundIndex = index;
    refreshRoundsUI();
    loadMap(mapId);
    boardSettled().then(persistLocalStorage);
  };
}

// 换地图:原来的回合摆的是另一张图,留着没有意义,所以清掉。不拦着问,给一次撤销的机会
function switchMap(uuid) {
  if (!uuid || uuid === state.currentMapId) return;
  if (/^#map=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);   // 已经换走了,刷新别又跳回去
  const back = tacticUndo(), n = state.rounds.length, hadContent = roundsHaveContent(state.rounds);
  state.rounds = [{ id: 1, name: '第 1 步', snapshot: null }];
  state.currentRoundIndex = 0;
  refreshRoundsUI();
  loadMap(uuid);
  if (!hadContent) return;
  showToast(`换到「${nameOf(state.currentMap)}」，原来的 ${n} 个回合清掉了`, { action: '撤销', run: back });
}

// 选图页:一眼看得出是哪张图(小地图的形状),也看得出那张图的气质(底色)
function openMapPicker() {
  const card = m => {
    const [a, b] = mapLight(m), lu = ((_publicLineupsByMap || {})[m.displayName.toLowerCase()] || []).length;
    return `<div class="map-card ${m.uuid === state.currentMapId ? 'on' : ''}" style="--a:${a};--b:${b}">
      <button type="button" class="map-pick" data-map="${m.uuid}" aria-label="${escapeHTML(nameOf(m))}">
        ${m.listViewIcon ? `<img class="map-sky" src="${m.listViewIcon}" alt="" loading="lazy">` : ''}
        <img class="map-shape ${m.isCustom ? 'custom' : 'model'}" src="${m.isCustom ? mapImg(m) : `${ASSETS}/sand/${SAFE(m.displayName)}_t.webp`}" data-flat="${m.isCustom ? '' : mapImg(m)}" alt="" loading="lazy">
        <span class="map-cap"><b>${escapeHTML(nameOf(m))}</b><small><span>${escapeHTML(m.isCustom ? '自己上传的' : nameOf(m) === m.displayName ? '' : m.displayName)}</span>${lu ? `<i title="${lu} 条公共 Lineup">${lu} 条</i>` : ''}</small></span>
      </button>
      ${m.isCustom ? `<button type="button" class="x-btn map-del" data-del="${m.uuid}" aria-label="删除这张图">${ic('trash')}</button>` : ''}
    </div>`;
  };
  const official = state.maps.filter(m => !m.isCustom), custom = state.maps.filter(m => m.isCustom);
  const withSites = official.filter(m => m.tacticalDescription), noSites = official.filter(m => !m.tacticalDescription);
  const has = roundsHaveContent(state.rounds) || canvas.getObjects().some(o => o.data && o.data.type !== 'callout');
  const d = openSheet({
    title: '选地图', cls: 'sheet-maps', lead: (has ? '换图会清掉现在摆的回合，换完可以撤销。' : '') + '右下角是这张图上公共 Lineup 的条数',
    body: `
      <div class="map-grid">${withSites.map(card).join('')}</div>
      <h4>没有包点的小图</h4>
      <div class="map-grid">${noSites.map(card).join('')}</div>
      <h4>自己的图</h4>
      <div class="map-grid">${custom.map(card).join('')}<button type="button" class="map-card map-add" data-upload>${ic('plus')}<b>上传一张</b><small>PNG / JPG，6 MB 以内</small></button></div>`,
  });
  d.querySelectorAll('.map-shape.model').forEach(img => img.addEventListener('error', () => { img.classList.remove('model'); img.src = img.dataset.flat; }, { once: true }));   // 没有沙盘的图照旧用俯视图
  d.querySelectorAll('.map-sky').forEach(img => img.addEventListener('error', () => img.remove()));   // 官方横幅取不到(断网之类)就只留底色
  if (sandOn()) d.addEventListener('pointerover', e => { const p = e.target.closest('[data-map]'), m = p && official.find(x => x.uuid === p.dataset.map); if (m && m !== state.currentMap) sandData(m.displayName).catch(() => {}); });   // 指到哪张先取哪张
  d.addEventListener('click', e => {
    const pick = e.target.closest('[data-map]'), del = e.target.closest('[data-del]');
    if (pick) { d.close(); switchMap(pick.dataset.map); }
    else if (del) { d.close(); deleteCustomMap(del.dataset.del); }
    else if (e.target.closest('[data-upload]')) { d.close(); document.getElementById('customMapBtn').click(); }
  });
  const on = d.querySelector('.map-card.on .map-pick');
  if (on) on.focus({ preventScroll: true });
}

function loadMap(uuid) {
  const m = state.maps.find(x => x.uuid === uuid);
  if (!m) return;
  state.currentMapId = uuid;
  state.currentMapName = m.displayName;
  state.currentMap = m;
  document.getElementById('mapSelect').value = uuid;
  paintCurrentMap();
  clearLineupPreview();
  if (sandOn() && !m.isCustom) sandData(m.displayName).catch(() => {});    // 沙盘立着:和俯视图一起取,别等它到了再去

  const url = mapImg(m);   // 自定义图:用 dataURL;原版图:用本地 assets/maps
  // 从这里到地图图片回来、当前回合摆上画板之间,画板是空的(或还是上一套战术的东西)。
  // 这一段也按「正在恢复」算:不记撤销、不自动保存、不提交回合、不让切回合。
  // 不然这时候点别的回合,空画板会被当成当前回合存进去,晚到的棋子还会叠到别的回合上。
  state.restoring = true;
  fabric.Image.fromURL(url, (img, lost) => {
    // 图还在路上、用户已经切到别的地图:晚到的这张作废,否则会把后选的那张盖掉(「正在恢复」由后选的那次来收)
    if (state.currentMapId !== uuid) return;
    state.restoring = false;
    document.documentElement.classList.remove('landing-wait');
    if (lost) return;   // 图下不来时 fabric 给的是一张空图,不是 null
    setBackground(img);
    setTimeout(() => document.documentElement.classList.remove('landing'), 900);   // 从主页进来时垫的那张,画板淡入完就撤
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) canvas.wrapperEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 480, easing: 'ease-out' });
    state.restoring = true;
    _restoreSeq++;   // 画板要清空了:还在路上的旧恢复作废,别等会儿又摆回来
    canvas.getObjects().slice().forEach(o => canvas.remove(o));
    state.restoring = false;
    if (state.calloutsVisible && !m.isCustom) applyCallouts(m, img);  // 自定义图无 callouts
    const r = state.rounds[state.currentRoundIndex];
    if (r && r.snapshot) restoreRoundSnapshot(r.snapshot);
    else { state.undoStack = [JSON.stringify(filteredCanvasJSON())]; state.redoStack = []; }
    refreshLineupList();  // 不同地图有自己的 lineup
    sandMapChanged();
  });
}

// ---- 自定义地图上传 ----
function setupCustomMap() {
  const btn = document.getElementById('customMapBtn');
  const file = document.getElementById('customMapFile');
  const sel = document.getElementById('mapSelect');
  if (!btn || !file) return;
  btn.addEventListener('click', () => file.click());
  // 右键 mapSelect:当前是自定义图时弹删除菜单
  if (sel) {
    sel.addEventListener('contextmenu', e => {
      const cur = state.maps.find(m => m.uuid === state.currentMapId);
      if (cur && cur.isCustom) {
        e.preventDefault();
        deleteCustomMap(cur.uuid);
      }
    });
  }
  file.addEventListener('change', e => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    if (f.size > 6 * 1024 * 1024) {
      showToast('图片超过 6 MB，压小一点再传');
      file.value = '';
      return;
    }
    file.value = '';
    addCustomMapFromFile(f);
  });
  document.getElementById('mapBtn').addEventListener('click', openMapPicker);
  document.getElementById('boardHintTpl').addEventListener('click', openTemplatesPicker);
}

// 上传按钮、从桌面拖进来的图片,都走这里:先起名字,再加进地图清单并切过去
function addCustomMapFromFile(f) {
  const reader = new FileReader();
  reader.onload = async ev => {
    const defaultName = f.name.replace(/\.[a-z0-9]+$/i, '') || '自定义图';
    const r = await askForm({ title: '给这张地图起个名字', fields: [{ name: 'name', label: '', value: defaultName }], ok: '用这张图' });
    if (!r) return;
    // uuid 用 'custom-' 前缀避免和官方 uuid 冲突
    const newMap = {
      uuid: 'custom-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2,6),
      displayName: r.name.trim() || defaultName,
      dataUrl: ev.target.result,
      callouts: null,
      isCustom: true,
      createdAt: Date.now(),
    };
    state.maps.push(newMap);
    saveCustomMaps(state.maps.filter(m => m.isCustom));
    buildMapSelect();
    switchMap(newMap.uuid);
  };
  reader.readAsDataURL(f);
}

function deleteCustomMap(uuid) {
  const m = state.maps.find(x => x.uuid === uuid);
  if (!m || !m.isCustom) return;
  const wasCurrent = state.currentMapId === uuid;
  state.maps = state.maps.filter(x => x.uuid !== uuid);
  saveCustomMaps(state.maps.filter(x => x.isCustom));
  // 如果当前正在用这张,切回第一张官方图
  if (wasCurrent) {
    const first = state.maps.find(x => !x.isCustom);
    if (first) loadMap(first.uuid);
  }
  buildMapSelect();
  showToast(`删掉了「${m.displayName}」`, { action: '撤销', run: () => {
    state.maps.push(m);
    saveCustomMaps(state.maps.filter(x => x.isCustom));
    buildMapSelect();
    if (wasCurrent) loadMap(m.uuid);
  } });
}

function setBackground(img) {
  const cw = canvas.getWidth(), ch = canvas.getHeight();
  const scale = Math.min(cw / img.width, ch / img.height);
  const old = canvas.backgroundImage;
  if (old && old !== img && old.removeTexture) old.removeTexture(old.cacheKey);   // 上一张图染色时传进显卡的原图:fabric 自己不放,每换一张多压 4 MB
  img.scale(scale);
  // 官方小地图原图是一大片中灰,压在深色界面上太抢:染一层冷色、调暗,让 token 和战术线跳出来。
  // 用户自己上传的图保持原样。走 fabric 自带滤镜(而不是自己画一张染好的图塞进去):
  // 这样快照里记的底图地址还是原来那个短路径,不会变成一大串 dataURL 把存档和分享链接撑爆。
  if (!(state.currentMap && state.currentMap.isCustom)) {
    img.filters = [new fabric.Image.filters.BlendColor({ color: '#a4afe0', mode: 'multiply' })];
    img.applyFilters();
    img.set('opacity', 0.68);
  }
  canvas.setBackgroundImage(img, canvas.renderAll.bind(canvas), {
    originX: 'center', originY: 'center',
    left: cw / 2, top: ch / 2,
  });
}

// ================= CALLOUTS =================
function setupHelpModal() {
  const modal = document.getElementById('helpModal');
  const btn = document.getElementById('helpBtn');
  const open = () => modal.classList.remove('hidden');
  const close = () => modal.classList.add('hidden');
  btn.addEventListener('click', open);
  modal.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', close));
  document.getElementById('cheatsheetPin').addEventListener('click', () => { close(); document.getElementById('cheatsheet').classList.remove('hidden'); });
  window.addEventListener('keydown', e => {
    // Esc:关掉最上面那个弹窗(以前只有这一个弹窗认 Esc)
    if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) {
      if (!document.getElementById('cmdkModal').classList.contains('hidden')) { closeCmdk(); return; }
      const open = [...document.querySelectorAll('.skin-detail:not(.hidden), .modal:not(.hidden)')];
      const top = open.find(m => m.id === 'skinDetail') || open[open.length - 1];
      if (top) { top.querySelector('[data-close]').click(); e.preventDefault(); }
      else document.getElementById('layersPanel').classList.add('hidden');
      return;
    }
    if (e.key === '?' && !_isTextInputFocused(e.target) && !document.querySelector('dialog[open]')) {
      modal.classList.contains('hidden') ? open() : close(); e.preventDefault();
    }
  });
}

function setupSizeSlider() {
  const slider = document.getElementById('sizeSlider');
  const display = document.getElementById('sizeValue');
  if (isCompact()) { slider.value = 60; state.sizeMultiplier = 0.6; display.textContent = '60%'; }   // 手机上画板小,棋子默认小一号
  slider.addEventListener('input', () => {
    const m = slider.value / 100;
    state.sizeMultiplier = m;
    display.textContent = `${slider.value}%`;
    applyTokenSize();
  });
}

function applyTokenSize() {
  canvas.getObjects().forEach(o => {
    if (!o.data) return;
    if (o.data.type === 'ability') {
      // ability group(图标 + 效果圆)用 set scale,保留内部布局比例
      o.set({ scaleX: state.sizeMultiplier, scaleY: state.sizeMultiplier });
      o.setCoords();
      return;
    }
    const base = SIZE_BASE[o.data.type];
    if (!base) return;
    o.scaleToWidth(base * state.sizeMultiplier);
    o.setCoords();
  });
  canvas.requestRenderAll();
}

function setupCalloutsToggle() {
  // 手机上画板上面那排按钮收成一颗,点开才展开(样式里只有小屏才收)
  const fc = document.getElementById('floatingControls'), more = document.getElementById('boardMore');
  const setOpen = on => { fc.classList.toggle('open', on); more.setAttribute('aria-expanded', on); };
  more.addEventListener('click', () => setOpen(!fc.classList.contains('open')));
  document.addEventListener('pointerdown', e => { if (!e.target.closest('#floatingControls, #layersPanel')) setOpen(false); });
  const btn = document.getElementById('toggleCallouts');
  btn.classList.toggle('active', state.calloutsVisible);
  btn.addEventListener('click', () => {
    state.calloutsVisible = !state.calloutsVisible;
    btn.classList.toggle('active', state.calloutsVisible);
    clearCallouts();
    if (state.calloutsVisible && state.currentMap && canvas.backgroundImage) {
      applyCallouts(state.currentMap, canvas.backgroundImage);
    }
    canvas.requestRenderAll();
  });
}

function clearCallouts() {
  canvas.getObjects()
    .filter(o => o.data && o.data.type === 'callout')
    .forEach(o => canvas.remove(o));
}

// 报点的游戏内坐标 → 小地图上的 0–1 归一化坐标。
// valorant-api 的约定是 x、y 对调:小地图横向用 location.y,纵向用 location.x。
// (以前按 x→横、y→纵直接算,报点全标错了地方,多数还落在图外被丢掉。)
function calloutNorm(map, c) {
  return [
    c.location.y * map.xMultiplier + map.xScalarToAdd,
    c.location.x * map.yMultiplier + map.yScalarToAdd,
  ];
}

function applyCallouts(map, bgImg) {
  if (!map || !map.callouts || !bgImg) return;
  const cw = canvas.getWidth(), ch = canvas.getHeight();
  const scale = bgImg.scaleX;
  const imgW = bgImg.width * scale;
  const imgH = bgImg.height * scale;
  const offsetX = cw / 2 - imgW / 2;
  const offsetY = ch / 2 - imgH / 2;
  const px = Math.max(5.8, Math.min(8.5, cw / 66));    // 画板小的时候字也小一点,不然全叠在一起

  map.callouts.forEach(c => {
    if (!c.location || !c.regionName) return;
    const [nx, ny] = calloutNorm(map, c);
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return;
    const cx = offsetX + nx * imgW;
    const cy = offsetY + ny * imgH;

    const text = new fabric.Text(c.regionName.toUpperCase(), {
      left: cx, top: cy,
      originX: 'center', originY: 'center',
      fontSize: px, fontFamily: 'system-ui, -apple-system, "Helvetica Neue", sans-serif', fontWeight: '600',
      charSpacing: 90,
      fill: 'rgba(226, 232, 255, 0.6)',
      stroke: 'rgba(5, 7, 10, 0.85)', strokeWidth: px * 0.3, paintFirst: 'stroke',
      selectable: false, evented: false, hoverCursor: 'default',
      excludeFromExport: true,
      data: { type: 'callout' },
    });
    canvas.add(text);
    canvas.sendToBack(text);
  });
}

// ================= AGENT PALETTE =================
function buildAgentGrid() {
  const grid = document.getElementById('agentGrid');
  // 按 role 分组
  const groups = {};
  state.agents.forEach(a => {
    const r = roleOf(a);
    if (!groups[r]) groups[r] = [];
    groups[r].push(a);
  });
  const order = ['Duelist', 'Initiator', 'Sentinel', 'Controller'];
  const labelKey = { Duelist: 'duelist', Initiator: 'initiator', Sentinel: 'sentinel', Controller: 'controller' };
  order.forEach(role => {
    const ags = groups[role];
    if (!ags || !ags.length) return;
    // section header(跨 3 列)
    const head = document.createElement('div');
    head.className = 'agent-group-title';
    head.dataset.role = role;
    const k = labelKey[role];
    head.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ROLE_ICONS[role]}</svg><span data-i18n="${k}">${t(k)}</span><span class="ag-count">${ags.length}</span>`;
    grid.appendChild(head);
    // agents
    ags.forEach(a => {
      const card = document.createElement('div');
      card.className = 'agent-card';
      card.draggable = true;
      card.dataset.agentId = a.uuid;
      card.dataset.role = role;
      card.title = `${nameOf(a)} · ${roleLabel(a)}\n\n${descOf(a)}`;
      card.innerHTML = `
        <img src="${ASSETS}/agents/t/${SAFE(a.displayName)}.webp" alt="${nameOf(a)}">
        <div class="name">${nameOf(a)}</div>
      `;
      card.addEventListener('dragstart', e => {
        e.dataTransfer.setData('agent-id', a.uuid);
        e.dataTransfer.effectAllowed = 'copy';
      });
      grid.appendChild(card);
    });
  });
  markAgentsOnBoard();
}

// 当前回合已经上场的特工,左栏里打个点
function markAgentsOnBoard() {
  if (!canvas) return;
  const on = new Set(canvas.getObjects().filter(o => o.data && o.data.type === 'agent').map(o => o.data.agentId));
  document.querySelectorAll('#agentGrid .agent-card').forEach(c => c.classList.toggle('on-board', on.has(c.dataset.agentId)));
}

let _roleFilterBound = false;
function setupRoleFilter() {
  const labelKey = { all: 'all', Duelist: 'duelist', Initiator: 'initiator', Sentinel: 'sentinel', Controller: 'controller' };
  // 重渲染 chip 内 HTML(每次切语言都跑)。只管带 data-role 的:标星那颗没有 role,以前被写成了 "undefined"
  document.querySelectorAll('#roleFilter .role-chip[data-role], #lineupRoleFilter .role-chip[data-role]').forEach(btn => {
    const role = btn.dataset.role;
    const k = labelKey[role] || role;
    const labelHTML = `<span data-i18n="${k}">${t(k)}</span>`;
    if (role !== 'all' && ROLE_ICONS[role]) {
      btn.innerHTML = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${ROLE_ICONS[role]}</svg>${labelHTML}`;
    } else {
      btn.innerHTML = labelHTML;
    }
  });
  // 事件只绑一次(防止 rebuildLocalizedUI 重复调用导致多次绑定)
  if (_roleFilterBound) return;
  _roleFilterBound = true;
  document.querySelectorAll('#roleFilter .role-chip').forEach(btn => {
    const role = btn.dataset.role;
    btn.addEventListener('click', () => {
      document.querySelectorAll('#roleFilter .role-chip').forEach(b => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.agent-card').forEach(card => {
        const match = role === 'all' || card.dataset.role === role;
        card.classList.toggle('role-hidden', !match);
      });
      // section header 也跟着过滤
      document.querySelectorAll('.agent-group-title').forEach(h => {
        const match = role === 'all' || h.dataset.role === role;
        h.classList.toggle('role-hidden', !match);
      });
    });
  });
}

function setupPaletteTabs() {
  document.querySelectorAll('.ptab').forEach(btn => btn.addEventListener('click', () => showPaletteTab(btn.dataset.tab)));
  matchMedia('(max-width: 999px)').addEventListener('change', () => { if (!isCompact() && ['abilities', 'lineups'].includes(document.body.dataset.mtab)) showPaletteTab('agents'); });
}
function showPaletteTab(tab) {
  document.querySelectorAll('.ptab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.getElementById('agentTab').classList.toggle('hidden', tab !== 'agents');
  document.getElementById('weaponTab').classList.toggle('hidden', tab !== 'weapons');
  document.getElementById('markerTab').classList.toggle('hidden', tab !== 'markers');
  document.body.dataset.mtab = tab;   // 手机版面靠它决定下半屏放哪一块
}

function buildMarkerList() {
  const list = document.getElementById('markerList');
  list.innerHTML = '';
  MARKERS.forEach(m => {
    const card = document.createElement('div');
    card.className = 'marker-card';
    card.draggable = true;
    card.dataset.markerKey = m.key;
    card.innerHTML = `
      <img src="${markerDataURL(m)}" alt="${m.label}">
      <div class="marker-label">${m.label}</div>
    `;
    card.addEventListener('dragstart', e => {
      e.dataTransfer.setData('marker-key', m.key);
      e.dataTransfer.effectAllowed = 'copy';
    });
    list.appendChild(card);
  });
  document.getElementById('markerCount').textContent = MARKERS.length;
}

function addMarkerToken(m, x, y) {
  fabric.Image.fromURL(markerDataURL(m), img => {
    const size = SIZE_BASE.marker * state.sizeMultiplier;
    img.scaleToWidth(size);
    img.set({
      left: x, top: y,
      originX: 'center', originY: 'center',
      data: { type: 'marker', markerKey: m.key, markerLabel: m.label, markerColor: m.color, uid: newUid() },
    });
    img.setControlsVisibility({ ml: false, mr: false, mt: false, mb: false });
    canvas.add(img);
    canvas.setActiveObject(img);
    canvas.requestRenderAll();
    if (typeof fadeInObject === 'function') fadeInObject(img);  // v100
  });
}

const WEAPON_CAT_COLORS = {
  'Pistols':       '#94a3b8',
  'SMGs':          '#06b6d4',
  'Shotguns':      '#f97316',
  'Rifles':        '#fbbf24',
  'Sniper Rifles': '#a78bfa',
  'Heavy Weapons': '#ef4444',
  'Misc':          '#64748b',
};

function buildWeaponList() {
  const list = document.getElementById('weaponList');
  list.innerHTML = '';
  const CAT_ORDER = [
    ['Pistols', '手枪'],
    ['SMGs', '冲锋枪'],
    ['Shotguns', '霰弹枪'],
    ['Rifles', '步枪'],
    ['Sniper Rifles', '狙击枪'],
    ['Heavy Weapons', '重型武器'],
    ['Misc', '近战'],
  ];
  const byCat = new Map();
  state.weapons.forEach(w => {
    const cat = (w.shopData && w.shopData.category) || 'Misc';
    if (!byCat.has(cat)) byCat.set(cat, []);
    byCat.get(cat).push(w);
  });
  // 已知顺序优先,未知放最后
  const ordered = [];
  CAT_ORDER.forEach(([key, label]) => {
    if (byCat.has(key)) ordered.push([key, label, byCat.get(key)]);
  });
  byCat.forEach((ws, key) => {
    if (!CAT_ORDER.find(([k]) => k === key)) ordered.push([key, key, ws]);
  });

  ordered.forEach(([catKey, label, ws]) => {
    ws.sort((a, b) => ((a.shopData||{}).cost||0) - ((b.shopData||{}).cost||0));
    const section = document.createElement('div');
    const color = WEAPON_CAT_COLORS[catKey] || '#94a3b8';
    const title = document.createElement('div');
    title.className = 'weapon-section-title';
    title.innerHTML = `<span class="cat-dot" style="background:${color}"></span>${label}<span class="ag-count">${ws.length}</span>`;
    section.appendChild(title);
    const grid = document.createElement('div');
    grid.className = 'weapon-section-grid';
    ws.forEach(w => {
      const cost = (w.shopData && w.shopData.cost) || 0;
      const card = document.createElement('div');
      card.className = 'weapon-card';
      card.draggable = true;
      card.dataset.weaponId = w.uuid;
      const wallPenetration = (w.weaponStats || {}).wallPenetration || '';
      card.title = `${nameOf(w)} · $${cost}${wallPenetration ? '\n墙穿：' + wallPenetration.replace('EWallPenetrationDisplayType::','') : ''}\n${label}`;
      card.innerHTML = `
        <img src="${ASSETS}/weapons/${SAFE(w.displayName)}.png" alt="${nameOf(w)}" loading="lazy">
        <div class="weapon-name">${nameOf(w)}</div>
        <div class="weapon-cost">${cost === 0 ? '免费' : cost}</div>
      `;
      card.addEventListener('dragstart', e => {
        e.dataTransfer.setData('weapon-id', w.uuid);
        e.dataTransfer.effectAllowed = 'copy';
      });
      grid.appendChild(card);
    });
    section.appendChild(grid);
    list.appendChild(section);
  });
}

// 技能槽位 → 游戏里的默认按键(被动没有按键)
const ABILITY_KEY = { Grenade: 'C', Ability1: 'Q', Ability2: 'E', Ultimate: 'X' };

function updateAbilityPanel(agentId) {
  const list = document.getElementById('abilityList');
  const sub = document.getElementById('selectedAgent');
  if (!agentId) {
    sub.textContent = '';
    list.innerHTML = `<div class="hint" data-i18n="abilityHint">${escapeHTML(t('abilityHint'))}</div>`;
    return;
  }
  const a = state.agents.find(x => x.uuid === agentId);
  if (!a) return;
  sub.textContent = nameOf(a);
  list.innerHTML = '';
  (a.abilities || []).forEach((ab, idx) => {
    if (!ab.displayIcon) return;
    const card = document.createElement('div');
    card.className = 'ability-card';
    card.style.setProperty('--rc', roleColor(a));
    card.draggable = true;
    card.dataset.abilityKey = `${agentId}|${idx}`;
    card.title = `${nameOf(ab)}\n\n${descOf(ab)}`;
    const key = ABILITY_KEY[ab.slot];
    card.innerHTML = `
      <img src="${abilityIconURL(a, ab)}" alt="">
      <span class="ability-name">${nameOf(ab)}</span>
      ${key ? `<kbd class="ability-key">${key}</kbd>` : '<span class="ability-key passive">被动</span>'}
    `;
    card.addEventListener('dragstart', e => {
      e.dataTransfer.setData('ability-key', `${agentId}|${idx}`);
      e.dataTransfer.effectAllowed = 'copy';
    });
    list.appendChild(card);
  });
  const n = getCurrentMapLineups().filter(l => (luMeta(l).agent || {}).uuid === a.uuid).length;
  if (!n) return;
  list.insertAdjacentHTML('beforeend', `<button type="button" class="lu-jump">${ic('route')}${escapeHTML(t('luJump').replace('{n}', n).replace('{a}', nameOf(a)))}${ic('chev', 'ic-chev')}</button>`);
  list.lastElementChild.addEventListener('click', () => {
    const q = document.getElementById('lineupSearch');
    q.value = nameOf(a); q.dispatchEvent(new Event('input'));
    if (isCompact()) showPaletteTab('lineups');
  });
}
function abilityIconURL(a, ab) {
  return `${ASSETS}/agents/${SAFE(a.displayName)}_ability_${SAFE(ab.slot || 'x')}_${SAFE(ab.displayName || 'ability')}.png`;
}

// ================= DRAG & DROP onto CANVAS =================
// 两种放法:拖过去;或者点一下(拿起来)再点地图。后一种是手机上唯一能用的 —— 触屏上浏览器的拖放基本不工作。
let _armed = null;   // 拿在手里的那个 { kind, id }

function placeItem({ kind, id }, x, y) {
  if (kind === 'agent') {
    const a = state.agents.find(v => v.uuid === id);
    if (a) addAgentToken(a, x, y);
  } else if (kind === 'ability') {
    const [aid, idx] = id.split('|');
    const a = state.agents.find(v => v.uuid === aid);
    if (a && a.abilities && a.abilities[+idx]) addAbilityToken(a, a.abilities[+idx], x, y);
  } else if (kind === 'weapon') {
    const w = state.weapons.find(v => v.uuid === id);
    if (w) addWeaponToken(w, x, y);
  } else if (kind === 'marker') {
    const m = MARKERS.find(v => v.key === id);
    if (m) addMarkerToken(m, x, y);
  }
}

function setupDnD() {
  const wrap = document.getElementById('canvasWrap');
  wrap.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  wrap.addEventListener('drop', e => {
    e.preventDefault();
    const p = canvas.getPointer(e);    // 画板放大、平移过也算得对
    const r = canvas.upperCanvasEl.getBoundingClientRect();
    if (e.clientX < r.left || e.clientY < r.top || e.clientX > r.right || e.clientY > r.bottom) return;
    for (const kind of ['agent', 'ability', 'weapon', 'marker']) {
      const id = e.dataTransfer.getData({ agent: 'agent-id', ability: 'ability-key', weapon: 'weapon-id', marker: 'marker-key' }[kind]);
      if (id) { placeItem({ kind, id }, p.x, p.y); return; }
    }
  });

  // 点卡片 = 拿起来
  document.addEventListener('click', e => {
    const card = e.target.closest && e.target.closest('.agent-card, .ability-card, .weapon-card, .marker-card');
    if (!card) return;
    const d = card.dataset;
    const item = d.agentId ? { kind: 'agent', id: d.agentId } : d.abilityKey ? { kind: 'ability', id: d.abilityKey } : d.weaponId ? { kind: 'weapon', id: d.weaponId } : { kind: 'marker', id: d.markerKey };
    if (_armed && _armed.kind === item.kind && _armed.id === item.id) { disarm(); return; }
    arm(item, card, e);
  });
  // 点地图 = 放下。抢在 fabric 前面接住这一下,不然会变成框选或点中底下的棋子。按着 Shift 可以连着放
  ['mousedown', 'touchstart'].forEach(type => canvas.wrapperEl.addEventListener(type, e => {
    if (!_armed || (type === 'mousedown' && e.button !== 0) || (e.touches && e.touches.length > 1)) return;
    e.preventDefault(); e.stopPropagation();
    const p = canvas.getPointer(e);
    placeItem(_armed, p.x, p.y);
    if (!e.shiftKey) disarm();
  }, { capture: true, passive: false }));
  document.addEventListener('pointermove', e => { if (_armed) moveGhost(e); });
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && _armed) disarm(); });
  // 拿着东西去点工具栏、弹窗:当作不放了,不然头像会挂在弹窗上
  document.addEventListener('pointerdown', e => { if (_armed && !e.target.closest('.canvas-container, .palette')) disarm(); }, true);
}

function arm(item, card, e) {
  disarm();
  if (state.currentTool !== 'select') setTool('select');
  _armed = item;
  card.classList.add('armed');
  document.body.classList.add('arming');
  const g = document.createElement('div');
  g.id = 'ghost'; g.className = 'ghost ghost-' + item.kind;
  g.innerHTML = `<img src="${card.querySelector('img').src}" alt="">`;
  document.body.appendChild(g);
  moveGhost(e);
  const name = (card.querySelector('.name, .ability-name, .weapon-name, .marker-label') || {}).textContent || '';
  showToast(`点一下地图，放下「${name.trim()}」`, 2600);
}
function moveGhost(e) {
  const g = document.getElementById('ghost');
  if (!g) return;
  g.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
  g.classList.toggle('over', !!(e.target.closest && e.target.closest('.canvas-container')));
}
function disarm() {
  _armed = null;
  document.body.classList.remove('arming');
  document.querySelectorAll('.armed').forEach(c => c.classList.remove('armed'));
  document.getElementById('ghost')?.remove();
}

function addWeaponToken(w, x, y) {
  const url = `${ASSETS}/weapons/${SAFE(w.displayName)}.png`;
  fabric.Image.fromURL(url, img => {
    const width = SIZE_BASE.weapon * state.sizeMultiplier;
    img.scaleToWidth(width);
    img.set({
      left: x, top: y,
      originX: 'center', originY: 'center',
      data: { type: 'weapon', weaponId: w.uuid, weaponName: w.displayName, uid: newUid() },
    });
    img.setControlsVisibility({ ml: false, mr: false, mt: false, mb: false });
    canvas.add(img);
    canvas.setActiveObject(img);
    canvas.requestRenderAll();
  });
}

function countAgentsInCanvas() {
  return canvas.getObjects().filter(o => o.data && o.data.type === 'agent').length;
}

function renumberAgents() {
  const agents = canvas.getObjects().filter(o => o.data && o.data.type === 'agent');
  agents.forEach((g, i) => {
    const newNum = i + 1;
    if (g.data.num === newNum) return;
    g.data.num = newNum;
    // group children: [img, ring, badge, badgeText],找到 type='text' 的更新文字
    if (g._objects) {
      const txt = g._objects.find(c => c.type === 'text');
      if (txt) txt.set('text', String(newNum));
    }
    // dirty 标记让 fabric 重画 group 缓存
    g.dirty = true;
  });
  canvas.requestRenderAll();
}

function addAgentToken(a, x, y) {
  const url = `${ASSETS}/agents/${SAFE(a.displayName)}_displayIcon.png`;
  const num = countAgentsInCanvas() + _pendingAgents + 1;
  _pendingAgents++;
  const rc = roleColor(a);

  fabric.Image.fromURL(url, img => {
    _pendingAgents--;
    const size = SIZE_BASE.agent * state.sizeMultiplier;
    img.scaleToWidth(size);
    img.set({ originX: 'center', originY: 'center', left: 0, top: 0 });
    // 圆形裁切(clipPath 用 image 内部坐标,所以 radius 用未 scale 的尺寸)
    img.clipPath = new fabric.Circle({
      radius: img.width / 2,
      originX: 'center', originY: 'center',
    });

    const ring = new fabric.Circle({
      radius: size / 2 + 1.5, fill: 'transparent',
      stroke: rc, strokeWidth: 2.5,
      originX: 'center', originY: 'center',
    });

    const off = size / 2 - 4;
    const badge = new fabric.Circle({
      radius: 9, fill: rc,
      stroke: '#0a0e14', strokeWidth: 1.5,
      left: off, top: -off,
      originX: 'center', originY: 'center',
    });
    const badgeText = new fabric.Text(String(num), {
      fontSize: 11, fill: '#0a0e14', fontWeight: '700',
      fontFamily: 'sans-serif',
      left: off, top: -off,
      originX: 'center', originY: 'center',
    });

    const group = new fabric.Group([img, ring, badge, badgeText], {
      left: x, top: y,
      originX: 'center', originY: 'center',
      data: { type: 'agent', agentId: a.uuid, agentName: a.displayName, role: roleOf(a), num, uid: newUid() },
    });
    group.setControlsVisibility({ ml: false, mr: false, mt: false, mb: false });
    canvas.add(group);
    canvas.setActiveObject(group);
    renumberAgents();
    canvas.requestRenderAll();
    if (typeof fadeInObject === 'function') fadeInObject(group);  // v100
  });
}

// 不同 slot 的技能效果半径(canvas 单位,Passive=0 表示不画效果圆)
const ABILITY_SLOT_RADIUS = {
  Ability1: 38, Ability2: 38,
  Grenade: 32, Ultimate: 56, Passive: 0,
};

// 判断技能效果形状:
//   cosmic divide          → 超长细线(Astra 终极穿透屏障)
//   sky smoke 类           → 多圆(Brimstone 3 烟阵)
//   wall/barrier/screen 类  → 长矩形
//   recon/scan/drone/spycam → 三角形(扇形简化)
//   其他                    → 单圆

// 按 ability 名猜 lineup 类型(strats.gg 5 大类:smoke/flash/molly/recon/setup)
function guessLineupType(name) {
  const n = String(name || '').toLowerCase();
  if (/smoke|cover|orb|tide|screen|cloud/.test(n)) return 'smoke';
  if (/flash|blind|paranoia|curveball|dazzler/.test(n)) return 'flash';
  if (/molly|incendiary|fire|fault|aftershock|snake|hot\s*hands|napalm|hunter/.test(n)) return 'molly';
  if (/recon|scan|drone|spycam|bolt|trapwire|owl|seekers|guiding|trailblazer|alarm/.test(n)) return 'recon';
  if (/wall|barrier|turret|lockdown|alarm|cage/.test(n)) return 'setup';
  return 'setup';
}

function abilityShape(ab) {
  const name = (ab.displayName || '').toLowerCase();
  const divideKw = /cosmic\s*divide|cosmic.*?divide/;
  const turretKw = /\bturret\b/;
  const birdKw = /\b(guiding|seekers|trailblazer|skye|seeker)\b/;  // Skye 鸟 / 老虎 / 追踪球 = 弯曲飞行轨迹
  const multiKw = /\b(sky\s*smoke|skysmoke)\b/;
  const wallKw = /\b(wall|barrier|screen|tide|blaze|smokescreen)\b/;
  const scanKw = /\b(recon|scan|drone|spycam|tripwire|trapwire|bolt|hunter|owl|shock|stinger|paranoia|incendiary|fault|aftershock|run\s*it)\b/;
  if (divideKw.test(name)) {
    return { shape: 'rect', width: 280, height: 4 };
  }
  if (turretKw.test(name)) {
    // 炮塔 = 圆(身体) + 三角(视野扇形)
    return { shape: 'triangle-circle', triW: 64, triH: 56, circleR: 8 };
  }
  if (birdKw.test(name)) {
    // 鸟 / 追踪球飞行轨迹:波浪 polyline,5 点 zigzag(比 wall 路径更弯,线更细)
    return {
      shape: 'polyline',
      points: [[-65, 0], [-32, -18], [0, 5], [32, -18], [65, 0]],
      strokeWidth: 3,
    };
  }
  if (multiKw.test(name)) {
    return { shape: 'multi-circle', count: 3, radius: 22, spacing: 32 };
  }
  if (wallKw.test(name)) {
    // 4 段折墙(贴合 valorant 实际游戏中墙可折):5 点 zigzag
    const span = ab.slot === 'Ultimate' ? 70 : 50;
    const wave = 8;
    return {
      shape: 'polyline',
      points: [[-span, 0], [-span / 2, wave], [0, -wave], [span / 2, wave], [span, 0]],
      strokeWidth: 9,
    };
  }
  if (scanKw.test(name)) {
    const w = ab.slot === 'Ultimate' ? 120 : 80;
    const h = ab.slot === 'Ultimate' ? 90 : 60;
    return { shape: 'triangle', width: w, height: h };
  }
  const radius = ABILITY_SLOT_RADIUS[ab.slot] != null ? ABILITY_SLOT_RADIUS[ab.slot] : 32;
  return { shape: 'circle', radius };
}

function addAbilityToken(a, ab, x, y) {
  const slot = SAFE(ab.slot || 'x');
  const dn = SAFE(ab.displayName || 'ability');
  const url = `${ASSETS}/agents/${SAFE(a.displayName)}_ability_${slot}_${dn}.png`;
  const rc = roleColor(a);
  const shapeDef = abilityShape(ab);

  fabric.Image.fromURL(url, img => {
    const baseSize = SIZE_BASE.ability;
    img.scaleToWidth(baseSize);
    img.set({ originX: 'center', originY: 'center', left: 0, top: 0 });

    const children = [];
    if (shapeDef.shape === 'triangle-circle') {
      // 炮塔身体小圆(0,0)+ 视野三角(向上展开)
      children.push(new fabric.Triangle({
        width: shapeDef.triW, height: shapeDef.triH,
        originX: 'center', originY: 'center',
        left: 0, top: -shapeDef.triH / 2 - 2,  // 三角向上偏移让底边贴近圆
        fill: rc + '33',
        stroke: rc, strokeWidth: 2,
        strokeDashArray: [5, 4],
      }));
      children.push(new fabric.Circle({
        radius: shapeDef.circleR,
        originX: 'center', originY: 'center', left: 0, top: 0,
        fill: rc + '55',
        stroke: rc, strokeWidth: 1.5,
      }));
    } else if (shapeDef.shape === 'multi-circle') {
      // 3 个圆呈三角排列(顶点向上)
      const s = shapeDef.spacing;
      const r = shapeDef.radius;
      [[0, -s], [-s * 0.866, s * 0.5], [s * 0.866, s * 0.5]].forEach(([dx, dy]) => {
        children.push(new fabric.Circle({
          radius: r,
          originX: 'center', originY: 'center', left: dx, top: dy,
          fill: rc + '33',
          stroke: rc, strokeWidth: 2,
          strokeDashArray: [5, 4],
        }));
      });
    } else if (shapeDef.shape === 'rect') {
      children.push(new fabric.Rect({
        width: shapeDef.width, height: shapeDef.height,
        originX: 'center', originY: 'center', left: 0, top: 0,
        fill: rc + '33',
        stroke: rc, strokeWidth: 2,
        strokeDashArray: [5, 4],
      }));
    } else if (shapeDef.shape === 'polyline') {
      const pts = shapeDef.points.map(p => ({ x: p[0], y: p[1] }));
      children.push(new fabric.Polyline(pts, {
        fill: '',
        stroke: rc,
        strokeWidth: shapeDef.strokeWidth || 8,
        strokeLineCap: 'round',
        strokeLineJoin: 'round',
        strokeDashArray: [5, 4],
      }));
    } else if (shapeDef.shape === 'triangle') {
      // 三角形向上(顶点朝上 ≈ 默认朝向),用户用 [ ] 旋转改方向
      children.push(new fabric.Triangle({
        width: shapeDef.width, height: shapeDef.height,
        originX: 'center', originY: 'center', left: 0, top: 0,
        fill: rc + '33',
        stroke: rc, strokeWidth: 2,
        strokeDashArray: [5, 4],
      }));
    } else if (shapeDef.shape === 'circle' && shapeDef.radius > 0) {
      children.push(new fabric.Circle({
        radius: shapeDef.radius,
        originX: 'center', originY: 'center', left: 0, top: 0,
        fill: rc + '33',
        stroke: rc, strokeWidth: 2,
        strokeDashArray: [5, 4],
      }));
    }
    children.push(img);

    const group = new fabric.Group(children, {
      left: x, top: y,
      originX: 'center', originY: 'center',
      scaleX: state.sizeMultiplier, scaleY: state.sizeMultiplier,
      data: {
        type: 'ability',
        agentId: a.uuid, abilitySlot: ab.slot, abilityName: ab.displayName,
        role: roleOf(a),
        uid: newUid(),
      },
    });
    group.setControlsVisibility({ ml: false, mr: false, mt: false, mb: false });
    canvas.add(group);
    canvas.setActiveObject(group);
    canvas.requestRenderAll();
    if (typeof fadeInObject === 'function') fadeInObject(group);  // v100
  });
}

// ================= TOOLBAR =================
function setupToolbar() {
  document.querySelectorAll('.tool').forEach(btn => {
    btn.addEventListener('click', () => setTool(btn.dataset.tool));
  });
  document.getElementById('deleteBtn').addEventListener('click', deleteSelected);
  document.getElementById('clearBtn').addEventListener('click', clearAll);
  document.getElementById('undoBtn').addEventListener('click', undo);
  document.getElementById('redoBtn').addEventListener('click', redo);
}

function setTool(tool) {
  state.currentTool = tool;
  document.querySelectorAll('.tool').forEach(b => {
    b.classList.toggle('active', b.dataset.tool === tool);
    b.setAttribute('aria-pressed', b.dataset.tool === tool);
  });
  const isSelect = tool === 'select';
  canvas.selection = isSelect;
  canvas.isDrawingMode = (tool === 'pen');
  if (canvas.isDrawingMode) {
    canvas.freeDrawingBrush.color = document.getElementById('colorPicker').value;
    canvas.freeDrawingBrush.width = 3;
  }
  canvas.defaultCursor = isSelect ? 'default' : 'crosshair';
  canvas.hoverCursor = isSelect ? 'move' : 'crosshair';
  canvas.forEachObject(o => {
    if (o.data && (o.data.type === 'callout' || o.data.type === 'trail')) return;
    o.selectable = isSelect;
    o.evented = isSelect;
  });
  if (!isSelect) canvas.discardActiveObject();
  canvas.requestRenderAll();
}

function getColor() { return document.getElementById('colorPicker').value; }
function alphaFill(hex) { return hex + '40'; }

function onMouseDown(opt) {
  const tool = state.currentTool;
  if (tool === 'select' || tool === 'pen') return;
  const p = canvas.getPointer(opt.e);
  const color = getColor();

  if (tool === 'curve') {
    state.drawing = { startX: p.x, startY: p.y, points: [[p.x, p.y]], obj: null };
    return;
  }

  if (tool === 'text') {
    const t = new fabric.IText('文字', {
      left: p.x, top: p.y, fill: color,
      fontSize: 18, fontFamily: 'sans-serif', fontWeight: '600',
      stroke: '#0a0e14', strokeWidth: 2, paintFirst: 'stroke',
      data: { type: 'text', uid: newUid() },
    });
    canvas.add(t);
    canvas.setActiveObject(t);
    setTool('select');
    t.enterEditing();
    t.selectAll();
    return;
  }

  state.drawing = { startX: p.x, startY: p.y, obj: null };

  if (tool === 'circle') {
    state.drawing.obj = new fabric.Circle({
      left: p.x, top: p.y, radius: 1,
      fill: alphaFill(color), stroke: color, strokeWidth: 2,
      originX: 'center', originY: 'center',
      data: { type: 'circle', uid: newUid() },
    });
    canvas.add(state.drawing.obj);
  } else if (tool === 'rect') {
    state.drawing.obj = new fabric.Rect({
      left: p.x, top: p.y, width: 1, height: 1,
      fill: alphaFill(color), stroke: color, strokeWidth: 2,
      data: { type: 'rect', uid: newUid() },
    });
    canvas.add(state.drawing.obj);
  } else if (tool === 'arrow') {
    state.drawing.obj = makeArrow(p.x, p.y, p.x + 1, p.y + 1, color);
    canvas.add(state.drawing.obj);
  }
}

function onMouseMove(opt) {
  if (!state.drawing) return;
  const p = canvas.getPointer(opt.e);
  const { startX, startY, obj } = state.drawing;
  const tool = state.currentTool;

  if (tool === 'circle') {
    obj.set({ radius: Math.max(1, Math.hypot(p.x - startX, p.y - startY)) });
  } else if (tool === 'rect') {
    obj.set({
      left: Math.min(p.x, startX), top: Math.min(p.y, startY),
      width: Math.max(1, Math.abs(p.x - startX)),
      height: Math.max(1, Math.abs(p.y - startY)),
    });
  } else if (tool === 'arrow') {
    canvas.remove(obj);
    state.drawing.obj = makeArrow(startX, startY, p.x, p.y, getColor());
    canvas.add(state.drawing.obj);
  } else if (tool === 'curve') {
    // 距离上一点 > 5 才采样,避免点太密
    const pts = state.drawing.points;
    const last = pts[pts.length - 1];
    if (Math.hypot(p.x - last[0], p.y - last[1]) > 5) {
      pts.push([p.x, p.y]);
      if (obj) canvas.remove(obj);
      state.drawing.obj = makeCurvedArrow(pts, getColor());
      if (state.drawing.obj) canvas.add(state.drawing.obj);
    }
  }
  canvas.requestRenderAll();
}

function onMouseUp() {
  if (!state.drawing) return;
  const { obj } = state.drawing;
  if (obj) {
    const tool = state.currentTool;
    let tooSmall = false;
    if (tool === 'circle' && obj.radius < 4) tooSmall = true;
    if (tool === 'rect' && (obj.width < 4 || obj.height < 4)) tooSmall = true;
    if (tool === 'curve' && state.drawing.points && state.drawing.points.length < 3) tooSmall = true;
    if (tooSmall) canvas.remove(obj);
  }
  state.drawing = null;
}

function makeCurvedArrow(points, color) {
  if (!points || points.length < 2) return null;
  const pts = points.map(p => ({ x: p[0], y: p[1] }));
  const line = new fabric.Polyline(pts, {
    fill: '',
    stroke: color, strokeWidth: 3,
    strokeLineCap: 'round', strokeLineJoin: 'round',
    originX: 'left', originY: 'top',
  });
  const n = points.length;
  const [px1, py1] = points[Math.max(0, n - 4)];
  const [px2, py2] = points[n - 1];
  const angle = Math.atan2(py2 - py1, px2 - px1) * 180 / Math.PI;
  const head = new fabric.Triangle({
    left: px2, top: py2,
    width: 14, height: 14,
    angle: angle + 90, fill: color,
    originX: 'center', originY: 'center',
  });
  return new fabric.Group([line, head], {
    data: { type: 'arrow', uid: newUid() },
  });
}

function makeArrow(x1, y1, x2, y2, color) {
  const dx = x2 - x1, dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;
  const headSize = Math.min(16, Math.max(6, length * 0.25));

  const line = new fabric.Line([0, 0, Math.max(0, length - headSize), 0], {
    stroke: color, strokeWidth: 3,
    originX: 'left', originY: 'center',
  });
  const head = new fabric.Triangle({
    left: length, top: 0,
    width: headSize, height: headSize,
    angle: 90, fill: color,
    originX: 'center', originY: 'center',
  });
  return new fabric.Group([line, head], {
    left: x1, top: y1, angle,
    originX: 'left', originY: 'center',
    data: { type: 'arrow', uid: newUid() },
  });
}

// ================= DELETE / CLEAR =================
function deleteSelected() {
  const objs = canvas.getActiveObjects().filter(o => !o.data || o.data.type !== 'callout');
  if (!objs.length) return;
  const hadAgent = objs.some(o => o.data && o.data.type === 'agent');
  objs.forEach(o => canvas.remove(o));
  canvas.discardActiveObject();
  if (hadAgent) renumberAgents();
  canvas.requestRenderAll();
}

// 给「撤销」用:记下眼前这个回合现在的样子。点撤销的时候人可能已经切到别的回合了 —— 写回原来那个,别盖在眼前这个上
function canvasUndo() {
  const r = state.rounds[state.currentRoundIndex], before = JSON.stringify(filteredCanvasJSON());
  return () => {
    if (r === state.rounds[state.currentRoundIndex]) restoreFromJSON(before);
    else if (state.rounds.includes(r)) { r.snapshot = before; r.thumbnail = ''; refreshRoundsUI(); showToast(`「${r.name}」恢复成原来的样子了`); }
    else return showToast('那个回合已经不在了，没法撤销');
    debouncedAutoSave();
  };
}

function clearAll() {
  if (_switching) return;
  const userObjs = canvas.getObjects().filter(o => !o.data || o.data.type !== 'callout');
  if (!userObjs.length) return;
  const back = canvasUndo();
  canvas.discardActiveObject();
  userObjs.forEach(o => canvas.remove(o));
  canvas.requestRenderAll();
  const n = userObjs.filter(o => !o.data || !['trail', 'label'].includes(o.data.type)).length;
  if (n) showToast(`清空了当前回合的 ${n} 个对象`, { action: '撤销', run: back });
}

// ================= UNDO / REDO =================
function recordState() {
  if (state.restoring) return;
  const snap = JSON.stringify(filteredCanvasJSON());
  if (state.undoStack[state.undoStack.length - 1] === snap) return;
  state.undoStack.push(snap);
  if (state.undoStack.length > 80) state.undoStack.shift();
  state.redoStack = [];
  updateObjCount();
  debouncedAutoSave();
}

// 换回合滑到一半时,撤销栈里还是上一回合的东西,这时候撤销会把它盖到新回合上 → 不响应,滑完再按
function undo() {
  if (_switching || state.undoStack.length < 2) return;
  state.redoStack.push(state.undoStack.pop());
  restoreFromJSON(state.undoStack[state.undoStack.length - 1]);
}

function redo() {
  if (_switching || !state.redoStack.length) return;
  const snap = state.redoStack.pop();
  state.undoStack.push(snap);
  restoreFromJSON(snap);
}

function filteredCanvasJSON() {
  const json = canvas.toJSON(['data']);
  json.objects = (json.objects || []).filter(o => !o.data || (o.data.type !== 'callout' && o.data.type !== 'trail' && o.data.type !== 'align-guide' && o.data.type !== 'label'));
  return json;
}

function clearTrails() {
  canvas.getObjects()
    .filter(o => o.data && o.data.type === 'trail')
    .forEach(o => canvas.remove(o));
}

function adjustAbilityEffect(factor) {
  const obj = canvas.getActiveObject();
  if (!obj || !obj.data || obj.data.type !== 'ability' || !obj._objects) {
    showToast('请先选中一个技能效果对象');
    return;
  }
  // 三角 + 圆复合(炮塔):前 2 个是 triangle + circle,跟着一起缩
  const isTriCirc = obj._objects.length === 3
    && obj._objects[0].type === 'triangle' && obj._objects[1].type === 'circle';
  if (isTriCirc) {
    const tri = obj._objects[0];
    const circ = obj._objects[1];
    const newW = Math.max(20, Math.min(300, tri.width * factor));
    const newH = Math.max(15, Math.min(220, tri.height * factor));
    tri.set({ width: newW, height: newH, top: -newH / 2 - 2 });
    const newR = Math.max(3, Math.min(40, circ.radius * factor));
    circ.set('radius', newR);
    obj.dirty = true; obj.addWithUpdate(); obj.setCoords();
    canvas.fire('object:modified', { target: obj });
    canvas.requestRenderAll();
    return;
  }
  // 多圆 group:image 在末尾,前面 N 个圆都缩
  const isMulti = obj._objects.length > 2 && obj._objects.slice(0, -1).every(o => o.type === 'circle');
  if (isMulti) {
    obj._objects.slice(0, -1).forEach(c => {
      const newR = Math.max(6, Math.min(80, c.radius * factor));
      c.set('radius', newR);
      // 同时缩放间距:left/top 也乘 factor
      c.set({ left: c.left * factor, top: c.top * factor });
    });
  } else {
    const effect = obj._objects[0];
    if (!effect) return;
    if (effect.type === 'circle') {
      const newR = Math.max(6, Math.min(200, effect.radius * factor));
      effect.set('radius', newR);
    } else if (effect.type === 'rect') {
      const newW = Math.max(20, Math.min(400, effect.width * factor));
      effect.set('width', newW);
    } else if (effect.type === 'triangle') {
      const newW = Math.max(20, Math.min(300, effect.width * factor));
      const newH = Math.max(15, Math.min(220, effect.height * factor));
      effect.set({ width: newW, height: newH });
    } else if (effect.type === 'polyline') {
      // 等比缩放每个 point 距离中心
      const newPoints = effect.points.map(p => ({ x: p.x * factor, y: p.y * factor }));
      effect.set('points', newPoints);
      effect._setPositionDimensions({});  // 让 fabric 重算 bbox
    } else {
      return;
    }
  }
  // 强制 group 重算 bbox + 重画 cache
  obj.dirty = true;
  obj.addWithUpdate();
  obj.setCoords();
  canvas.fire('object:modified', { target: obj });
  canvas.requestRenderAll();
}

function rotateSelected(deltaDeg) {
  const objs = canvas.getActiveObjects().filter(o => !o.data || (o.data.type !== 'callout' && o.data.type !== 'trail'));
  if (!objs.length) return;
  objs.forEach(o => {
    o.set('angle', ((o.angle || 0) + deltaDeg) % 360);
    o.setCoords();
  });
  canvas.fire('object:modified', { target: objs[0] });
  canvas.requestRenderAll();
}

function resetRotation() {
  const obj = canvas.getActiveObject();
  if (!obj) return;
  obj.set('angle', 0);
  obj.setCoords();
  canvas.fire('object:modified', { target: obj });
  canvas.requestRenderAll();
}

function selectAll() {
  const objs = canvas.getObjects().filter(o =>
    !o.data || (o.data.type !== 'callout' && o.data.type !== 'trail')
  );
  if (!objs.length) return;
  canvas.discardActiveObject();
  const sel = new fabric.ActiveSelection(objs, { canvas });
  canvas.setActiveObject(sel);
  canvas.requestRenderAll();
}

// 恢复是异步的:要等棋子的图片到齐,才一起摆上画板。这期间又开始了一次新的恢复(或画板被清空)时,
// 先来的那一批作废,只摆最后一次的 —— 不然两批都会摆上去,叠出重复的棋子。
let _restoreSeq = 0;
// 往画板上摆东西是异步的;要等摆完再做下一步的,await 它
function restoreFromJSON(json) {
  const seq = ++_restoreSeq;
  state.restoring = true;
  // 留下 callouts,删掉其他
  canvas.getObjects().slice()
    .filter(o => !o.data || o.data.type !== 'callout')
    .forEach(o => canvas.remove(o));
  canvas.discardActiveObject();

  const parsed = fitSnapshot(typeof json === 'string' ? JSON.parse(json) : structuredClone(json));
  const objs = (parsed.objects || []).filter(o => !o.data || o.data.type !== 'callout');
  if (!objs.length) { canvas.renderAll(); state.restoring = false; return Promise.resolve(); }

  return new Promise(done => fabric.util.enlivenObjects(objs, list => {
    if (seq !== _restoreSeq) return done();   // 已经被后来的一次恢复顶掉了
    list.forEach(o => canvas.add(o));
    // v73: 还原 token label
    if (typeof restoreLabelsAfterSnapshot === 'function') restoreLabelsAfterSnapshot();
    canvas.renderAll();
    state.restoring = false;
    done();
  }));
}

function restoreRoundSnapshot(snap) {
  restoreFromJSON(snap);
  state.undoStack = [snap];
  state.redoStack = [];
}

// ================= ROUNDS =================
function setupRounds() {
  document.getElementById('addRoundBtn').addEventListener('click', addRound);
  document.getElementById('playBtn').addEventListener('click', () => playSequence());
  document.getElementById('recordBtn').addEventListener('click', toggleRecord);
  setupPlaybackScrub();
}

let _scrubbing = false;
function setupPlaybackScrub() {
  const bar = document.getElementById('playbackProgress');
  bar.style.cursor = 'pointer';

  function tToRound(clientX) {
    const rect = bar.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const total = state.rounds.length;
    return Math.min(total - 1, Math.floor(t * total === total ? total - 0.0001 : t * total));
  }

  bar.addEventListener('mousedown', e => {
    if (_isPlaying) return;
    if (state.rounds.length <= 1) return;
    _scrubbing = true;
    bar.classList.add('scrubbing');
    const idx = tToRound(e.clientX);
    if (idx !== state.currentRoundIndex && !_switching) switchRound(idx);
    e.preventDefault();
  });

  window.addEventListener('mousemove', e => {
    if (!_scrubbing) return;
    if (_switching) return;
    const idx = tToRound(e.clientX);
    if (idx !== state.currentRoundIndex) switchRound(idx);
  });

  window.addEventListener('mouseup', () => {
    if (_scrubbing) {
      _scrubbing = false;
      bar.classList.remove('scrubbing');
    }
  });
}

function updatePlaybackBar(activeIdx) {
  const bar = document.getElementById('playbackProgress');
  if (!bar) return;
  const fill = bar.querySelector('.playback-fill');
  const label = bar.querySelector('.playback-label');
  const total = state.rounds.length;
  const idx = activeIdx != null ? activeIdx : state.currentRoundIndex;
  if (total <= 1) {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  fill.style.width = ((idx + 1) / total * 100) + '%';
  label.textContent = `回合 ${idx + 1} / ${total}`;
}

let _isPlaying = false;
async function playSequence(perRoundMs) {
  if (_isPlaying || state.rounds.length < 1) return;
  if (perRoundMs == null) {
    const sel = document.getElementById('speedSelect');
    perRoundMs = sel ? Number(sel.value) || 1600 : 1600;
  }
  const btn = document.getElementById('playBtn');
  _isPlaying = true; canvas.requestRenderAll();        // 沙盘不动就不画:叫醒它,停在第 1 步按播放镜头才会马上转
  btn.classList.add('playing');
  setBtn(btn, 'stop', t('stop'));
  const total = state.rounds.length;
  try {
    for (let i = 0; i < total; i++) {
      if (!_isPlaying) break;
      if (i !== state.currentRoundIndex) { await boardSettled(); switchRound(i); }
      updatePlaybackBar(i);
      await new Promise(r => setTimeout(r, perRoundMs));
    }
  } finally {
    _isPlaying = false;
    btn.classList.remove('playing');
    setBtn(btn, 'play', t('play'));
    updatePlaybackBar();
  }
}

let _recorder = null, _recordedBlobs = [], _recordStart = 0, _recordTimerId = null;
async function toggleRecord() {
  const btn = document.getElementById('recordBtn');
  if (_recorder) {
    _isPlaying = false;
    _recorder.stop();
    return;
  }
  if (state.rounds.length < 1) { showToast('没有回合可录'); return; }
  if (typeof MediaRecorder === 'undefined' || !canvas.lowerCanvasEl.captureStream) {
    showToast('浏览器不支持录制'); return;
  }
  const stream = (sandOn() ? _sand.canvasEl() : canvas.lowerCanvasEl).captureStream(30);   // 沙盘立着就录沙盘
  const mimeTypes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const mimeType = mimeTypes.find(t => MediaRecorder.isTypeSupported(t)) || 'video/webm';
  _recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 });
  _recordedBlobs = [];
  _recorder.ondataavailable = e => { if (e.data && e.data.size) _recordedBlobs.push(e.data); };
  _recorder.onstop = () => {
    clearInterval(_recordTimerId); _recordTimerId = null;
    const blob = new Blob(_recordedBlobs, { type: mimeType });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    download(url, `tactic-${state.currentMapName || 'map'}-${stamp}.webm`);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    _recorder = null;
    btn.classList.remove('recording');
    setBtn(btn, 'record', t('record'));
    const sec = ((Date.now() - _recordStart) / 1000).toFixed(1);
    showToast(`已下载 WebM · ${sec}s · ${(blob.size / 1024 / 1024).toFixed(2)} MB`);
  };
  _recorder.start();
  btn.classList.add('recording');
  _recordStart = Date.now();
  const refreshLabel = () => {
    const sec = ((Date.now() - _recordStart) / 1000).toFixed(1);
    setBtn(btn, 'stop', `${sec}s`);
    canvas.requestRenderAll();                         // 画面不动的时候录像没有帧可拿,录出来是 110 字节的空文件;录的时候每 0.1 秒画一笔
  };
  refreshLabel();
  _recordTimerId = setInterval(refreshLabel, 100);

  if (state.currentRoundIndex !== 0) switchRound(0);
  await new Promise(r => setTimeout(r, 400));
  await playSequence();
  await new Promise(r => setTimeout(r, 600));
  if (_recorder) _recorder.stop();
}

function commitCurrentRound() {
  if (state.restoring) return;
  if (state.currentRoundIndex < 0 || state.currentRoundIndex >= state.rounds.length) return;
  const r = state.rounds[state.currentRoundIndex];
  r.snapshot = JSON.stringify(filteredCanvasJSON());
  r.thumbnail = generateThumbnail();
  paintThumb(r);
}
// 只换这一张卡的图,不重画整条
function paintThumb(r) {
  const el = document.getElementById('roundsList').children[state.rounds.indexOf(r)]?.querySelector('.round-thumb');
  if (el && r.thumbnail) el.style.backgroundImage = `url('${r.thumbnail}')`;
}
// 从分享链接、文件读进来的回合不带缩略图:在背后的小画布上一张张补(不碰正在用的画板)
let _fillingThumbs = false;
async function fillThumbnails() {
  if (_fillingThumbs) return;
  _fillingThumbs = true;
  try {
    for (const r of state.rounds.filter(r => r.snapshot && !r.thumbnail)) {
      const snap = JSON.parse(r.snapshot), side = snap.backgroundImage && snap.backgroundImage.left * 2;
      if (!side) continue;
      const c = new fabric.StaticCanvas(null, { width: side, height: side, enableRetinaScaling: false });
      await new Promise(done => c.loadFromJSON(snap, done));
      if (!r.thumbnail) { r.thumbnail = c.toDataURL({ format: 'jpeg', quality: 0.6, multiplier: 260 / side }); paintThumb(r); }
      c.dispose();
    }
  } catch (e) { /* 补不出来就还是空的,不影响用 */ } finally { _fillingThumbs = false; }
}

function generateThumbnail() {
  try {
    return canvas.toDataURL({ format: 'jpeg', quality: 0.6, multiplier: 260 / canvas.getWidth() });   // 固定 260px 宽,手机上的小画板也一样清楚
  } catch (e) {
    return null;
  }
}

function refreshRoundsUI() {
  const list = document.getElementById('roundsList');
  list.innerHTML = '';
  state.rounds.forEach((r, idx) => {
    const card = document.createElement('div');
    card.className = 'round-card' + (idx === state.currentRoundIndex ? ' active' : '');
    const canDelete = state.rounds.length > 1;
    card.title = r.note ? `${r.name}\n${r.note}` : `${r.name}（双击改名、写备注）`;
    card.innerHTML = `
      <div class="round-thumb"${r.thumbnail ? ` style="background-image:url('${r.thumbnail}')"` : ''}></div>
      <div class="round-cap"><span class="round-num">${idx + 1}</span><span class="round-name">${escapeHTML(r.name)}</span>${r.note ? '<i class="round-note" aria-label="有备注"></i>' : ''}</div>
      ${canDelete ? `<button class="round-delete" title="删除" aria-label="删除「${escapeHTML(r.name)}」">${ic('x')}</button>` : ''}
    `;
    card.addEventListener('click', e => {
      if (e.target.closest('.round-delete')) { deleteRound(idx); return; }
      if (idx === state.currentRoundIndex && isCompact()) { editRound(idx); return; }   // 触屏没有双击的习惯:再点一下当前这张就是改
      switchRound(idx);
    });
    card.addEventListener('dblclick', () => { if (!isCompact()) editRound(idx); });
    list.appendChild(card);
  });
  const on = list.children[state.currentRoundIndex];
  const box = isCompact() ? document.getElementById('timeline') : list;    // 手机上整条一起滚
  if (on && box.scrollWidth > box.clientWidth) box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  updatePlaybackBar();
  if (state.rounds.some(r => r.snapshot && !r.thumbnail)) setTimeout(fillThumbnails, 300);
}

async function editRound(idx) {
  const r = state.rounds[idx];
  if (!r) return;
  const out = await askForm({
    title: `回合 ${idx + 1}`,
    fields: [
      { name: 'name', label: '名字', value: r.name },
      { name: 'note', label: '备注', rows: 3, value: r.note || '', placeholder: '这一步的时机、站位、触发条件。演示的时候会显示出来' },
    ],
    extra: state.rounds.length > 1 ? '<button class="btn btn-quiet" type="button" data-extra="del">删除这个回合</button>' : '',
  });
  if (!out) return;
  if (out._extra === 'del') { deleteRound(idx); return; }
  r.name = out.name.trim() || r.name;
  r.note = out.note.trim();
  refreshRoundsUI();
  debouncedAutoSave();
}

let _switching = false;
// 等画板摆完、换回合的滑动做完、刚放的棋子都到齐,再动手(最多 10 秒)。没完的时候画板上是半截的东西,谁这时候读它、改它都会弄错
async function boardSettled() {
  for (let i = 0; i < 200 && (_switching || state.restoring || _imgsComing); i++) await new Promise(r => setTimeout(r, 50));
}
function switchRound(idx) {
  // 画板还在恢复(刚载入的战术还没摆完)时不切,等它摆完再点:
  // 这时候切,没摆完的画板会被存成当前回合,晚到的棋子又叠到新回合上。
  if (_switching || state.restoring) return;
  if (idx === state.currentRoundIndex) return;
  if (idx < 0 || idx >= state.rounds.length) return;
  _switching = true;
  commitCurrentRound();
  state.currentRoundIndex = idx;
  refreshRoundsUI();
  const r = state.rounds[idx];
  animateToSnapshot(r.snapshot).then(() => {
    state.undoStack = [JSON.stringify(filteredCanvasJSON())];
    state.redoStack = [];
    _switching = false;
  }).catch(err => {
    console.error('switchRound failed:', err);
    _switching = false;
    state.restoring = false;
  });
}

function uidOf(o) { return (o && o.data && o.data.uid) || null; }

// 箭头在画板上经过哪些点(直的两个点,弯的一串);瞄准线不算路
function arrowPath(o) {
  const l = o.data && o.data.type === 'arrow' && !o.data.isAimLine && o._objects && o._objects[0], tip = l && o._objects[1];
  if (!l || !tip) return null;
  const m = l.calcTransformMatrix(), put = (x, y) => fabric.util.transformPoint({ x, y }, m);
  const p = l.points ? l.points.map(q => put(q.x - l.pathOffset.x, q.y - l.pathOffset.y)) : [put(-l.width / 2, 0), put(l.width / 2, 0)];
  return [...p, fabric.util.transformPoint({ x: 0, y: 0 }, tip.calcTransformMatrix())];
}
// 从 (ax,ay) 走到 (bx,by):有一条从脚边出发、到终点附近的箭头就沿着它走,没有就走直线(返回 null)
function walkAlong(paths, ax, ay, bx, by) {
  const near = canvas.getWidth() * 0.06, far = (p, x, y) => Math.hypot(p.x - x, p.y - y);
  const hit = paths.filter(p => far(p[0], ax, ay) < near && far(p[p.length - 1], bx, by) < near)
    .sort((p, q) => far(p[0], ax, ay) + far(p[p.length - 1], bx, by) - far(q[0], ax, ay) - far(q[q.length - 1], bx, by))[0];
  if (!hit) return null;
  const pts = [{ x: ax, y: ay }, ...hit.slice(1, -1), { x: bx, y: by }], len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + far(pts[i], pts[i - 1].x, pts[i - 1].y));
  const all = len[len.length - 1];
  return t => {
    const d = Math.min(1, Math.max(0, t)) * all; let i = 1; while (i < len.length - 1 && len[i] < d) i++;
    const k = (d - len[i - 1]) / (len[i] - len[i - 1] || 1), a = pts[i - 1], b = pts[i];
    return [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k];
  };
}

async function animateToSnapshot(snapJSON) {
  try {
  state.restoring = true;
  canvas.discardActiveObject();
  clearTrails();  // 切换前先清上一回合的尾迹

  const currentObjs = canvas.getObjects()
    .filter(o => !o.data || (o.data.type !== 'callout' && o.data.type !== 'trail'));
  const newData = snapJSON ? fitSnapshot(JSON.parse(snapJSON)) : { objects: [] };
  const newObjs = (newData.objects || [])
    .filter(o => !o.data || (o.data.type !== 'callout' && o.data.type !== 'trail'));

  const currentByUid = new Map();
  currentObjs.forEach(o => {
    const k = uidOf(o);
    if (k) currentByUid.set(k, o);
  });

  const newUids = new Set(newObjs.map(o => o.data && o.data.uid).filter(Boolean));
  const walks = currentObjs.map(arrowPath).filter(Boolean);   // 这一步画了哪些路:等会儿人沿着它走(得趁箭头还没淡掉的时候读)

  // 1) 删掉旧 round 里有但新 round 里没有的对象 + 所有没 uid 的(老数据兼容)
  const toRemove = currentObjs.filter(o => {
    const k = uidOf(o);
    return k ? !newUids.has(k) : true;
  });
  await Promise.all(toRemove.map(o => new Promise(res => {
    o.animate('opacity', 0, {
      duration: 220,
      onChange: () => canvas.requestRenderAll(),
      onComplete: () => { canvas.remove(o); res(); },
    });
  })));

  // 2) 任意类型对象 by uid 配对:有匹配 → 滑动;无 → fade in
  const pairs = [];
  const fresh = [];
  newObjs.forEach(no => {
    const k = no.data && no.data.uid;
    if (k) {
      const cur = currentByUid.get(k);
      if (cur) { pairs.push([cur, no]); return; }
    }
    fresh.push(no);
  });

  const animPairs = Promise.all(pairs.map(([cur, neo]) => new Promise(res => {
    const sx = cur.left, sy = cur.top, sa = cur.angle || 0;
    const dx = (neo.left || 0) - sx;
    const dy = (neo.top || 0) - sy;
    const da = ((neo.angle || 0) - sa);
    cur.set({
      flipX: !!neo.flipX, flipY: !!neo.flipY,
      scaleX: neo.scaleX != null ? neo.scaleX : cur.scaleX,
      scaleY: neo.scaleY != null ? neo.scaleY : cur.scaleY,
    });
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(da) < 0.5) { res(); return; }
    const at = cur.data && cur.data.type === 'agent' ? walkAlong(walks, sx, sy, sx + dx, sy + dy) : null;
    fabric.util.animate({
      startValue: 0, endValue: 1, duration: sandOn() ? 950 : at ? 760 : 520,
      easing: sandOn() ? fabric.util.ease.easeInOutQuad : fabric.util.ease.easeOutCubic,
      onChange: t => {
        const [x, y] = at ? at(t) : [sx + dx * t, sy + dy * t];
        cur.set({ left: x, top: y, angle: sa + da * t });
        canvas.requestRenderAll();
      },
      onComplete: () => { cur.setCoords(); res(); },
    });
  })));

  const animFresh = new Promise(res => {
    if (!fresh.length) { res(); return; }
    fabric.util.enlivenObjects(fresh, list => {
      list.forEach(o => {
        const targetOpacity = (o.opacity != null) ? o.opacity : 1;
        o.set('opacity', 0);
        canvas.add(o);
        o.animate('opacity', targetOpacity, {
          duration: 320,
          onChange: () => canvas.requestRenderAll(),
        });
      });
      setTimeout(res, 340);
    });
  });

  // 记录滑动轨迹(动画结束后绘制虚线)
  const trails = pairs.map(([cur, neo]) => ({
    sx: cur.left, sy: cur.top,
    ex: neo.left || 0, ey: neo.top || 0,
    color: (cur.data && (cur.data.markerColor || (ROLE_COLORS[cur.data.role] || {}).color)) || '#fff',   // 谁走的线就是谁的位置色
  })).filter(t => Math.hypot(t.ex - t.sx, t.ey - t.sy) > 10);

  await Promise.all([animPairs, animFresh]);

  // 画虚线轨迹(在 token 之下、callouts 之上)
  trails.forEach(t => {
    const line = new fabric.Line([t.sx, t.sy, t.ex, t.ey], {
      stroke: t.color, strokeWidth: 2,
      strokeDashArray: [5, 5],
      opacity: 0,
      selectable: false, evented: false, hoverCursor: 'default',
      excludeFromExport: true,
      data: { type: 'trail' },
    });
    canvas.add(line);
    line.animate('opacity', 0.55, {
      duration: 280, onChange: () => canvas.requestRenderAll(),
    });
  });
  // 让 callouts 沉底,token 浮在 trail 之上
  canvas.getObjects()
    .filter(o => o.data && o.data.type === 'trail')
    .forEach(t => canvas.sendToBack(t));
  canvas.getObjects()
    .filter(o => o.data && o.data.type === 'callout')
    .forEach(c => canvas.sendToBack(c));

  canvas.requestRenderAll();
  state.restoring = false;
  } catch (e) {
    console.error('animateToSnapshot:', e && e.message, e && e.stack);
    state.restoring = false;
    throw e;
  }
}

function addRound() {
  if (_switching || state.restoring) return;
  commitCurrentRound();
  const newId = state.rounds.reduce((m, r) => Math.max(m, r.id), 0) + 1;
  const snap = JSON.stringify(filteredCanvasJSON());
  state.rounds.push({ id: newId, name: `第 ${state.rounds.length + 1} 步`, snapshot: snap, thumbnail: state.rounds[state.currentRoundIndex].thumbnail });
  state.currentRoundIndex = state.rounds.length - 1;
  refreshRoundsUI();
  setTimeout(() => {
    const list = document.getElementById('roundsList');
    list.scrollLeft = list.scrollWidth;
  }, 0);
}

function deleteRound(idx) {
  if (state.rounds.length <= 1 || state.restoring || _switching) return;
  commitCurrentRound();
  const gone = state.rounds[idx], wasAt = state.currentRoundIndex;
  state.rounds.splice(idx, 1);
  if (state.currentRoundIndex >= state.rounds.length) {
    state.currentRoundIndex = state.rounds.length - 1;
  } else if (state.currentRoundIndex > idx) {
    state.currentRoundIndex--;
  }
  refreshRoundsUI();
  const show = () => { const r = state.rounds[state.currentRoundIndex]; if (r.snapshot) restoreRoundSnapshot(r.snapshot); };
  show();
  persistLocalStorage();
  showToast(`删掉了「${gone.name}」`, { action: '撤销', run: () => {
    commitCurrentRound();
    state.rounds.splice(idx, 0, gone);
    state.currentRoundIndex = Math.min(wasAt, state.rounds.length - 1);
    refreshRoundsUI();
    show();
    persistLocalStorage();
  } });
}

function escapeHTML(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

// ================= KEYBOARD =================
function setupKeys() {
  window.addEventListener('keydown', e => {
    const tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (document.querySelector('dialog[open], .modal:not(.hidden), .cmdk-modal:not(.hidden), .skin-detail:not(.hidden)')) return;
    const active = canvas.getActiveObject();
    if (active && active.isEditing) return;

    const k = e.key.toLowerCase();
    if (e.key === 'Delete' || e.key === 'Backspace') {
      deleteSelected(); e.preventDefault();
    } else if ((e.metaKey || e.ctrlKey) && k === 'z') {
      if (e.shiftKey) redo(); else undo();
      e.preventDefault();
    } else if ((e.metaKey || e.ctrlKey) && k === 'y') {
      redo(); e.preventDefault();
    } else if ((e.metaKey || e.ctrlKey) && k === 'a') {
      selectAll(); e.preventDefault();
    } else if (k === 'v') setTool('select');
    else if (k === 'a') setTool('arrow');
    else if (k === 'q') setTool('curve');
    else if (k === 'c') setTool('circle');
    else if (k === 'r') setTool('rect');
    else if (k === 't') setTool('text');
    else if (k === 'p') setTool('pen');
    else if (k === 's' && !e.metaKey && !e.ctrlKey && !e.altKey) toggleSand();
    else if (e.key === 'Escape' && _demoOn) {
      exitDemo();
      e.preventDefault();
    }
    // v63 数字键 1-9 直接跳回合
    else if (/^[1-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const idx = parseInt(e.key, 10) - 1;
      if (idx < state.rounds.length && idx !== state.currentRoundIndex) {
        switchRound(idx);
        if (_demoOn) updateDemoBar();
        e.preventDefault();
      }
    }
    // N 加新回合
    else if (e.key === 'n' && !e.metaKey && !e.ctrlKey) {
      const newBtn = document.getElementById('addRoundBtn');
      if (newBtn) { newBtn.click(); e.preventDefault(); }
    }
    // Space 切换演示模式播放(仅演示模式)
    else if (e.key === ' ' && _demoOn) {
      if (_demoPlayTimer) demoPause(); else demoPlay();
      e.preventDefault();
    }
    // D 切换演示模式
    else if (e.key === 'd' && !e.metaKey && !e.ctrlKey) {
      toggleDemo();
      e.preventDefault();
    }
    else if (e.key === 'ArrowLeft' && state.currentRoundIndex > 0) {
      switchRound(state.currentRoundIndex - 1);
      if (_demoOn) updateDemoBar();
      e.preventDefault();
    } else if (e.key === 'ArrowRight' && state.currentRoundIndex < state.rounds.length - 1) {
      switchRound(state.currentRoundIndex + 1);
      if (_demoOn) updateDemoBar();
      e.preventDefault();
    } else if (e.key === ']' || e.key === '[') {
      rotateSelected(e.key === ']' ? 15 : -15);
      e.preventDefault();
    } else if (e.key === '.' || e.key === ',') {
      adjustAbilityEffect(e.key === '.' ? 1.2 : 1/1.2);
      e.preventDefault();
    }
  });
}

// ================= EXPORT =================
function setupLangSelect() {
  const sel = document.getElementById('langSelect');
  if (!sel) return;
  sel.value = state.lang;
  sel.addEventListener('change', async () => {
    state.lang = sel.value;
    saveLangPref(sel.value);
    if (sel.value === 'en-US') {
      // 清掉本地化字段,回退英文
      state.maps.forEach(m => delete m.displayNameLocal);
      state.agents.forEach(a => {
        delete a.displayNameLocal; delete a.descriptionLocal;
        (a.abilities || []).forEach(ab => { delete ab.displayNameLocal; delete ab.descriptionLocal; });
      });
      state.weapons.forEach(w => delete w.displayNameLocal);
      rebuildLocalizedUI();
    } else {
      await fetchAndMergeLocalizedNames(sel.value);
    }
    showToast(t('langDone'));
  });
}

function setupExport() {
  document.getElementById('exportPng').addEventListener('click', exportPng);
  const sand = document.getElementById('sandBtn'); sand.addEventListener('click', toggleSand);
  for (const n of ['pointerenter', 'pointerdown', 'focus']) sand.addEventListener(n, warmSand);
  const allBtn = document.getElementById('exportPngAll');
  if (allBtn) allBtn.addEventListener('click', exportPngAllRounds);
  document.getElementById('exportJson').addEventListener('click', exportJson);
  const mdBtn = document.getElementById('exportMdBtn');
  if (mdBtn) mdBtn.addEventListener('click', exportTacticMarkdown);
  document.getElementById('shareBtn').addEventListener('click', onShareClick);
  document.getElementById('importJson').addEventListener('click', () => {
    document.getElementById('fileInput').click();
  });
  document.getElementById('fileInput').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => importJson(ev.target.result);
    reader.readAsText(file);
    e.target.value = '';
  });
}

// ================= 立体沙盘(sandtable.js,点到才加载)=================
let _sand = null, _sandBusy = false, _sandMod = null, _sandGot = {};
const sandOn = () => !!(_sand && _sand.isOn());
// 一张图的高低和光照。指到按钮、点了换图就先去取,真要立的时候直接拿
function sandData(name) {
  if (_sandGot.name === name) return _sandGot.p;
  const get = ext => fetch(`${ASSETS}/sand/${SAFE(name)}.${ext}`).then(r => { if (!r.ok) throw new Error('no-map'); return r; });
  const p = Promise.all([get('json').then(r => r.json()), get('webp').then(r => r.blob()).then(b => createImageBitmap(b))]);
  p.catch(() => { if (_sandGot.p === p) _sandGot = {}; });
  _sandGot = { name, p };
  return p;
}
// 三维库和沙盘的代码。库单独先要一声,不等 sandtable.js 到了才发现还差它
function sandMod() {
  if (!_sandMod) {
    document.head.append(Object.assign(document.createElement('link'), { rel: 'modulepreload', href: './vendor/three-0.169.0/three.module.min.js' }));
    _sandMod = import('./sandtable.js?' + (document.querySelector('script[src*="app.js"]').src.split('?')[1] || ''));
    _sandMod.catch(() => { _sandMod = null; });
  }
  return _sandMod;
}
// 鼠标指到、手指按到「沙盘」就先取着,点下去少等一截
function warmSand() {
  const m = state.currentMap;
  if (!m || m.isCustom || sandOn()) return;
  sandMod().catch(() => {}); sandData(m.displayName).catch(() => {});
}
function markSand(on, msg) {
  const b = document.getElementById('sandBtn');
  b.classList.toggle('active', on); b.setAttribute('aria-pressed', on);
  if (msg) showToast(msg);
}
async function toggleSand() {
  if (_sandBusy) return;
  if (sandOn()) { markSand(false); _sand.close(); return; }
  if (!state.currentMap || !canvas.backgroundImage) return;
  if (state.currentMap.isCustom) { showToast('自己上传的图没有高低数据，立不起来'); return; }
  _sandBusy = true; markSand(true); sandWait(true); warmSand();
  try {
    if (!_sand) {
      const mod = await sandMod();
      if (!mod.supported()) { markSand(false, '这个浏览器打不开三维画面，先用平面图'); return; }
      _sand = mod;
    }
    await boardSettled();
    canvas.discardActiveObject(); canvas.renderAll();
    await _sand.open({ canvas, host: document.getElementById('canvasWrap'), mapName: () => state.currentMap.displayName, kindOf: guessLineupType, playing: () => _isPlaying || !!_demoPlayTimer || !!_recorder, changed: markSand,
      data: name => { const p = sandData(name); _sandGot = {}; return p; } });      // 拿走就不再留着:图传进显卡后就放掉了
  } catch (e) {
    console.warn('sandtable', e);
    markSand(false, e && e.message === 'no-map' ? '这张图的沙盘还没做好' : '沙盘没立起来，平面图照常用');
  } finally { _sandBusy = false; sandWait(false); }
}
// 还在取东西:平面图照常在,按钮上的图标轻轻闪
const sandWait = on => document.getElementById('sandBtn').setAttribute('aria-busy', on);
// 立着的时候换了地图:跟着换;新图没有沙盘就回平面图
function sandMapChanged() {
  if (!sandOn()) return;
  const m = state.currentMap;
  sandWait(true);
  Promise.resolve(m.isCustom ? Promise.reject(new Error('no-map')) : _sand.setMap(m.displayName)).finally(() => sandWait(false)).catch(() => { markSand(false, '这张图没有沙盘，先回平面图'); _sand.close(); });
}

function exportPng() {
  if (sandOn()) { download(_sand.shot(), `sandtable-${state.currentMapName || 'map'}-r${state.currentRoundIndex + 1}.png`); return; }
  // 临时隐藏辅助层(callouts 标注 + 滑动轨迹),它们只是动画 / 导航辅助,不该出现在战术截图里
  const aux = canvas.getObjects().filter(o =>
    o.data && (o.data.type === 'callout' || o.data.type === 'trail')
  );
  aux.forEach(o => o.set('visible', false));
  canvas.renderAll();
  let url;
  try {
    url = canvas.toDataURL({ format: 'png', multiplier: 2 });
  } finally {
    aux.forEach(o => o.set('visible', true));
    canvas.renderAll();
  }
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  download(url, `tactic-${state.currentMapName || 'map'}-r${state.currentRoundIndex+1}-${stamp}.png`);
}

// 把所有回合拼成一张大图,一眼看完整套战术
async function exportPngAllRounds() {
  if (!state.rounds || state.rounds.length === 0) { showToast('没有回合可导出'); return; }
  // 先确保当前回合的最新编辑也存进 snapshot
  commitCurrentRound();
  const rounds = state.rounds;
  const n = rounds.length;
  if (n === 1) {
    exportPng();
    return;
  }
  showToast(`正在拼 ${n} 个回合…`, 20000);
  const cols = n <= 3 ? n : n <= 6 ? 3 : n <= 12 ? 4 : 5, rows = Math.ceil(n / cols);
  const T = 560, gap = 28, pad = 56, head = 118, cap = 62, foot = 34;   // 每格边长、间距、四周、标题、说明、落款
  const W = pad * 2 + cols * T + (cols - 1) * gap, H = pad * 2 + head + rows * (T + cap) + (rows - 1) * gap + foot;
  const out = Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = out.getContext('2d');
  const font = (px, w = 400) => { ctx.font = `${w} ${px}px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`; };
  // 底:和界面一样,近黑打底,加这张地图自己的两束光
  ctx.fillStyle = '#0b0c0f'; ctx.fillRect(0, 0, W, H);
  mapLight(state.currentMap).forEach((c, k) => {
    const g = ctx.createRadialGradient(k * W, k * H, 0, k * W, k * H, Math.max(W, H) * 0.75);
    g.addColorStop(0, c + '70'); g.addColorStop(1, c + '00');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  });
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f4f5f7'; font(46, 700); ctx.fillText(state.currentMap ? nameOf(state.currentMap) : state.currentMapName || '', pad, pad + 44);
  ctx.fillStyle = 'rgba(235,238,248,.62)'; font(22); ctx.fillText(`${n} 个回合 · ${new Date().toLocaleDateString('zh-CN')}`, pad, pad + 82);
  // 逐回合摆上去、截下来。整段时间都当作「正在恢复」,自动保存才不会把中间的画面当成用户的编辑存进去。
  // (以前没等棋子摆完就截,图多的回合会缺棋子)
  const show = v => canvas.getObjects().filter(o => o.data && ['callout', 'trail'].includes(o.data.type)).forEach(o => o.set('visible', v));
  for (let i = 0; i < n; i++) {
    const r = rounds[i], x = pad + (i % cols) * (T + gap), y = pad + head + Math.floor(i / cols) * (T + cap + gap);
    await restoreFromJSON(r.snapshot || '{"objects":[]}');
    state.restoring = true;
    show(false);
    const pic = canvas.toCanvasElement(T / canvas.getWidth());
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, T, T, 26); ctx.clip(); ctx.drawImage(pic, x, y, T, T); ctx.restore();
    ctx.beginPath(); ctx.roundRect(x, y, T, T, 26); ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = 'rgba(235,238,248,.5)'; font(22, 600); ctx.fillText(i + 1, x + 4, y + T + 36);
    const nx = x + 4 + ctx.measureText(i + 1).width + 12;
    ctx.fillStyle = '#f4f5f7'; ctx.fillText(escapeOver(r.name || ''), nx, y + T + 36);
    if (r.note) { ctx.fillStyle = 'rgba(235,238,248,.62)'; font(18); ctx.fillText(escapeOver(r.note.replace(/\s+/g, ' '), 28), x + 4, y + T + 60); }
  }
  await restoreFromJSON(rounds[state.currentRoundIndex].snapshot || '{"objects":[]}');
  show(true);
  canvas.renderAll();
  ctx.fillStyle = 'rgba(235,238,248,.4)'; font(17);
  ctx.fillText(`Generated by Valoplant · ${APP_URL}`, pad, H - pad + 6);
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  download(out.toDataURL('image/png'), `tactic-${state.currentMapName || 'map'}-${n}rounds-${stamp}.png`);
  showToast(`${n} 个回合拼好了，已下载`);
}
function escapeOver(s, limit) {
  if (!s) return '';
  const n = limit || 18;
  return s.length > n ? s.slice(0, n) + '…' : s;
}

function exportJson() {
  commitCurrentRound();
  const payload = {
    version: 2,
    mapId: state.currentMapId,
    mapName: state.currentMapName,
    savedAt: new Date().toISOString(),
    rounds: state.rounds.map(r => ({ id: r.id, name: r.name, note: r.note || '', snapshot: r.snapshot })),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  download(url, `tactic-${state.currentMapName || 'map'}-${stamp}.json`);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function importJson(text) {
  let data;
  try { data = JSON.parse(text); }
  catch (e) { showToast('这个文件读不了：不是有效的 JSON', 4000); return; }

  if (!data.rounds && data.canvas) {
    data.rounds = [{ id: 1, name: '回合 1', snapshot: JSON.stringify(data.canvas) }];
  }

  state.rounds = data.rounds || [{ id: 1, name: '第 1 步', snapshot: null }];
  state.currentRoundIndex = 0;
  refreshRoundsUI();
  if (data.mapId && state.maps.find(m => m.uuid === data.mapId)) {
    loadMap(data.mapId);
  }
  showToast(`读进来了：${state.rounds.length} 个回合`);
}

function download(url, filename) {
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
}

// ================= SELECTION =================
function onSelection(e) {
  const sel = (e.selected && e.selected[0]) || canvas.getActiveObject();
  if (sel && sel.data && ['agent', 'ability'].includes(sel.data.type)) updateAbilityPanel(sel.data.agentId);
  updateSelectionInfo(sel);
}

function updateSelectionInfo(obj) {
  const info = document.getElementById('selectionInfo');
  if (!info) return;
  const d = (obj && obj.data) || {};
  let icon = '', name = '', meta = '', desc = '', color = '';
  if (d.type === 'agent') {
    const a = state.agents.find(x => x.uuid === d.agentId);
    if (a) { icon = `<img class="si-icon" src="${agentIconURL(a)}" alt="">`; name = nameOf(a); meta = roleLabel(a) + (nameOf(a) !== a.displayName ? ' · ' + a.displayName : ''); desc = descOf(a); color = roleColor(a); }
  } else if (d.type === 'ability') {
    const a = state.agents.find(x => x.uuid === d.agentId), ab = a && a.abilities.find(b => b.slot === d.abilitySlot);
    if (a && ab) { icon = `<img class="si-icon si-ability" src="${abilityIconURL(a, ab)}" alt="">`; name = nameOf(ab); meta = nameOf(a) + (ABILITY_KEY[ab.slot] ? ' · ' + ABILITY_KEY[ab.slot] + ' 键' : ''); desc = descOf(ab); color = roleColor(a); }
  } else if (d.type === 'weapon') {
    const w = state.weapons.find(x => x.uuid === d.weaponId);
    if (w) { const c = (w.shopData && w.shopData.cost) || 0; icon = `<img class="si-icon si-weapon" src="${ASSETS}/weapons/${SAFE(w.displayName)}.png" alt="">`; name = nameOf(w); meta = c ? `${c} 信用点` : '免费'; color = '#8e8e93'; }
  } else if (d.type === 'marker') {
    const m = MARKERS.find(x => x.key === d.markerKey);
    icon = m ? `<img class="si-icon si-marker" src="${markerDataURL(m)}" alt="">` : ''; name = d.markerLabel || '标记'; meta = '战术标记'; color = d.markerColor || '#8e8e93';
  }
  if (!name) { info.classList.add('hidden'); return; }
  info.style.setProperty('--rc', color);
  info.innerHTML = `${icon}<div class="si-body"><b class="si-name">${escapeHTML(name)}</b><span class="si-meta">${escapeHTML(meta)}</span></div>${desc ? `<p class="si-desc" title="点一下展开 / 收起">${escapeHTML(desc)}</p>` : ''}`;
  const p = info.querySelector('.si-desc');
  if (p) p.addEventListener('click', () => p.classList.toggle('open'));
  info.classList.remove('hidden');
}

// ================= AUTOSAVE + STORAGE =================
const STORAGE_KEY = 'valoplant-tactic-v2';
const LINEUPS_KEY = 'valoplant-lineups-v1';
let _saveTimer = null;

function debouncedAutoSave() {
  clearTimeout(_saveTimer);
  _saveTimer = setTimeout(() => {
    commitCurrentRound();
    refreshRoundsUI();
    persistLocalStorage();
  }, 700);
}

function persistLocalStorage() {
  const payload = {
    version: 2,
    mapId: state.currentMapId,
    rounds: state.rounds,
    savedAt: Date.now(),
  };
  // 地址栏里还挂着分享串、而战术已经改过了:摘掉它。不摘的话一刷新读回来的是分享那一刻的旧版本,后来改的就丢了
  if (/^#(s|map)=/.test(location.hash) && !/embed=1/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    setSaveStatus('ok');
    if (typeof autoFolderSync === 'function') autoFolderSync();
    return true;
  } catch (e) {
    try {
      const stripped = { ...payload, rounds: payload.rounds.map(r => ({ id: r.id, name: r.name, note: r.note || '', snapshot: r.snapshot })) };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stripped));
      console.warn('localStorage 配额吃紧，自动保存已丢弃缩略图');
      setSaveStatus('ok', '已保存（无缩略）');
      return true;
    } catch (e2) {
      console.warn('localStorage 保存失败', e2);
      setSaveStatus('fail');
      return false;
    }
  }
}

function setSaveStatus(status, label) {
  const el = document.getElementById('saveStatus');
  if (!el) return;
  el.classList.remove('ok', 'fail');
  if (status === 'ok') {
    el.classList.add('ok');
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    el.textContent = label || `${t('saved')} ${hh}:${mm}`;
  } else if (status === 'fail') {
    el.classList.add('fail');
    el.textContent = label || t('saveFail');
  } else {
    el.textContent = label || t('unsaved');
  }
}

function checkOutOfBoundsRemoval(e) {
  if (state.restoring) return;
  const target = e && e.target;
  if (!target) return;
  const cw = canvas.getWidth(), ch = canvas.getHeight();
  const margin = 30;
  const toCheck = target.type === 'activeSelection' ? target._objects.slice() : [target];
  const dropped = [];
  toCheck.forEach(o => {
    if (o.data && (o.data.type === 'callout' || o.data.type === 'trail')) return;
    // ActiveSelection 内的子对象 left/top 是相对中心,要换成绝对中心位置
    let cx, cy;
    if (target.type === 'activeSelection') {
      cx = target.left + o.left;
      cy = target.top + o.top;
    } else {
      cx = o.left; cy = o.top;
    }
    if (cx < -margin || cy < -margin || cx > cw + margin || cy > ch + margin) {
      dropped.push(o);
    }
  });
  if (!dropped.length) return;
  if (target.type === 'activeSelection') canvas.discardActiveObject();
  const hadAgent = dropped.some(o => o.data && o.data.type === 'agent');
  dropped.forEach(o => canvas.remove(o));
  if (hadAgent) renumberAgents();
  canvas.requestRenderAll();
  showToast(`拖出画板，删除 ${dropped.length} 个对象`);
}

function updateObjCount() {
  const el = document.getElementById('objCount');
  if (!el) return;
  const objs = canvas.getObjects()
    .filter(o => !o.data || (o.data.type !== 'callout' && o.data.type !== 'trail'));
  el.textContent = `${objs.length} ${t('objects')}`;
  markAgentsOnBoard();
  document.body.classList.toggle('board-empty', !objs.length && state.rounds.length < 2);
}

// 地址带 #map=Ascent:从主页点进来的,直接开这张图(名字用英文名)
function mapFromHash() {
  const m = location.hash.match(/^#map=(\w+)/);
  return m && state.maps.find(x => !x.isCustom && SAFE(x.displayName) === m[1]);
}
// 上次的战术摆在别的图上:换图之前先存进「战术手册」,不然在新图上一动笔就把它盖掉了
function keepTactic() {
  const payload = getCurrentTacticPayload(), map = state.currentMap, books = loadPlaybooks();
  if (!payload.mapId || books.some(b => b.payload && b.payload.savedAt === payload.savedAt && b.mapId === payload.mapId)) return;
  books.unshift({ id: 'pb_' + Date.now().toString(36), name: `${nameOf(map)}，换图前自动留的`, mapId: payload.mapId, mapName: nameOf(map), payload, savedAt: Date.now() });
  savePlaybooks(books);
}

async function tryRestore() {
  // 1. share URL 优先
  const shareData = await loadFromHash();
  if (shareData && shareData.rounds && shareData.rounds.length) {
    applyRestoredData(shareData);
    if (document.documentElement.getAttribute('data-embed') !== '1') showToast('打开了别人分享的战术');
    return true;
  }
  // 2. localStorage
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (data.version !== 2 || !data.rounds || !data.rounds.length) return false;
    const hasUserObjs = data.rounds.some(r => {
      if (!r.snapshot) return false;
      try {
        const j = JSON.parse(r.snapshot);
        return j.objects && j.objects.length > 0;
      } catch { return false; }
    });
    if (!hasUserObjs) return false;
    const stamp = data.savedAt ? new Date(data.savedAt).toLocaleString([], { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '自动保存的';
    // 直接接着上次的来,不先弹一个框拦在前面;想从头开始,点提示条上那个按钮
    applyRestoredData(data);
    showToast(`接着上次的战术（${stamp}）`, { action: '从空白开始', run: () => {
      localStorage.removeItem(STORAGE_KEY);
      state.rounds = [{ id: 1, name: '第 1 步', snapshot: null }];
      state.currentRoundIndex = 0;
      refreshRoundsUI();
      loadMap(state.currentMapId);
      setSaveStatus('idle');
    } });
    return true;
  } catch (e) {
    console.warn('restore failed', e);
    return false;
  }
}

function applyRestoredData(data) {
  state.rounds = data.rounds.map(r => ({
    id: r.id, name: r.name, note: r.note || '',   // 备注以前漏了,刷新一次就没了
    snapshot: r.snapshot, thumbnail: r.thumbnail || null,
  }));
  state.currentRoundIndex = 0;
  refreshRoundsUI();
  if (data.mapId && state.maps.find(m => m.uuid === data.mapId)) {
    loadMap(data.mapId);
  } else {
    loadMap(state.maps[0].uuid);
  }
}

// ================= SHARE URL (gzip + base64url) =================
async function makeShareURL() {
  commitCurrentRound();
  const payload = JSON.stringify({
    v: 2, m: state.currentMapId,
    r: state.rounds.map(r => ({ id: r.id, name: r.name, n: r.note || undefined, s: r.snapshot })),
  });
  const stream = new Blob([payload]).stream()
    .pipeThrough(new CompressionStream('gzip'));
  const buf = await new Response(stream).arrayBuffer();
  const arr = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < arr.length; i += 1024) {
    bin += String.fromCharCode.apply(null, arr.subarray(i, Math.min(i + 1024, arr.length)));
  }
  const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${location.origin}${location.pathname}#s=${b64}`;
}

async function loadFromHash() {
  const m = location.hash.match(/#s=([A-Za-z0-9_-]+)/);
  if (!m) return null;
  try {
    let b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const buf = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const stream = new Blob([buf]).stream()
      .pipeThrough(new DecompressionStream('gzip'));
    const text = await new Response(stream).text();
    const parsed = JSON.parse(text);
    return {
      version: parsed.v || 2,
      mapId: parsed.m,
      rounds: (parsed.r || []).map(r => ({ id: r.id, name: r.name, note: r.n || '', snapshot: r.s, thumbnail: null })),
    };
  } catch (e) {
    console.warn('share hash decode failed', e);
    return null;
  }
}

async function onShareClick() {
  try {
    const url = await makeShareURL();
    // 同步更新地址栏(方便用户直接刷新看到分享态)
    history.replaceState(null, '', url);
    // v81: 打开 share modal,同时给链接 + iframe 嵌入代码 + 实时预览
    openShareModal(url);
  } catch (e) {
    showToast('分享链接没生成出来：' + e.message, 4000);
  }
}

// v81 🖼 share + iframe 嵌入 modal
function openShareModal(url) {
  const modal = document.getElementById('shareModal');
  if (!modal) {
    // 兜底:没找到 modal 就退回老行为
    copyText(url, `链接已复制（${(url.length / 1024).toFixed(1)} KB）`);
    return;
  }
  const urlInput = document.getElementById('shareUrlInput');
  const embedInput = document.getElementById('shareEmbedInput');
  const preview = document.getElementById('shareEmbedPreview');
  const copyUrlBtn = document.getElementById('shareCopyUrl');
  const copyEmbedBtn = document.getElementById('shareCopyEmbed');
  const sizeLabel = document.getElementById('shareUrlSize');

  // URL hash 里追加 &embed=1(hash 解析正则只匹配 base64 字符,不冲突)
  const embedUrl = url + (url.includes('#') ? '&embed=1' : '#embed=1');
  const iframeHTML = `<iframe src="${embedUrl}" width="100%" height="540" style="border:1px solid #2a3448;border-radius:8px;background:#0a0e14;max-width:960px" allowfullscreen></iframe>`;

  urlInput.value = url;
  embedInput.value = iframeHTML;
  if (sizeLabel) sizeLabel.textContent = `${(url.length / 1024).toFixed(1)} KB`;
  // 实时预览(用 srcdoc 避免重复 fetch / 缓存问题)
  if (preview) preview.src = embedUrl;

  modal.classList.remove('hidden');
  // 这个弹窗以前没绑关闭:× 和点背景都没反应,只能刷新页面
  modal.querySelectorAll('[data-close]').forEach(el => { el.onclick = () => modal.classList.add('hidden'); });

  copyUrlBtn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(url);
      copyUrlBtn.textContent = '已复制';
      setTimeout(() => { copyUrlBtn.textContent = '复制链接'; }, 1500);
    } catch {
      urlInput.select();
    }
  };
  copyEmbedBtn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(iframeHTML);
      copyEmbedBtn.textContent = '已复制';
      setTimeout(() => { copyEmbedBtn.textContent = '复制嵌入代码'; }, 1500);
    } catch {
      embedInput.select();
    }
  };
}

// v81 嵌入模式:URL #embed=1 或 ?embed=1 时,documentElement 已在 inline script 设置 data-embed,
// 这里负责显示 badge + 关闭欢迎/帮助等 modal(避免影响 iframe 父页面)
function applyEmbedMode() {
  const isEmbed = document.documentElement.getAttribute('data-embed') === '1';
  if (!isEmbed) return;
  // 显示底角 badge(给信息来源)
  const badge = document.getElementById('embedBadge');
  if (badge) badge.classList.remove('hidden');
  // 防御性关 modal(welcome / cmdk / help / cheatsheet)
  ['welcomeModal', 'cmdkModal', 'helpModal', 'cheatsheet', 'shareModal'].forEach(id => {
    document.getElementById(id)?.classList.add('hidden');
  });
  // 嵌入态:不在 localStorage 写入 welcome 标记(避免污染父页面?其实是 iframe 独立 storage,无所谓)
}

// ================= CONTEXT MENU =================
function setupContextMenu() {
  const menu = document.getElementById('contextMenu');

  function showMenuAt(clientX, clientY, target) {
    if (!target || (target.data && target.data.type === 'callout')) {
      menu.classList.add('hidden');
      return;
    }
    canvas.setActiveObject(target);
    canvas.requestRenderAll();
    menu.classList.remove('hidden');
    // 先显示再量:菜单有多高看内容,靠下、靠右点都不会伸出屏幕
    menu.style.left = Math.max(8, Math.min(clientX, window.innerWidth - menu.offsetWidth - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(clientY, window.innerHeight - menu.offsetHeight - 8)) + 'px';
  }

  canvas.upperCanvasEl.addEventListener('contextmenu', e => {
    e.preventDefault();
    const target = canvas.findTarget(e);
    showMenuAt(e.clientX, e.clientY, target);
  });

  // 📱 移动端 long-press(500ms)触发(v69)
  let _lpTimer = null;
  let _lpStartX = 0, _lpStartY = 0;
  const TOUCH_THRESHOLD = 10;
  canvas.upperCanvasEl.addEventListener('touchstart', e => {
    if (!e.touches || e.touches.length !== 1) return;
    const t = e.touches[0];
    _lpStartX = t.clientX; _lpStartY = t.clientY;
    const target = canvas.findTarget({ e, clientX: t.clientX, clientY: t.clientY });
    if (!target) return;
    clearTimeout(_lpTimer);
    _lpTimer = setTimeout(() => {
      // 触发短震动反馈(如果支持)
      if (navigator.vibrate) navigator.vibrate(20);
      showMenuAt(t.clientX, t.clientY, target);
    }, 500);
  }, { passive: true });
  canvas.upperCanvasEl.addEventListener('touchmove', e => {
    if (!e.touches || e.touches.length !== 1) { clearTimeout(_lpTimer); return; }
    const t = e.touches[0];
    if (Math.abs(t.clientX - _lpStartX) > TOUCH_THRESHOLD ||
        Math.abs(t.clientY - _lpStartY) > TOUCH_THRESHOLD) {
      clearTimeout(_lpTimer);
    }
  }, { passive: true });
  canvas.upperCanvasEl.addEventListener('touchend', () => clearTimeout(_lpTimer));
  canvas.upperCanvasEl.addEventListener('touchcancel', () => clearTimeout(_lpTimer));

  // 用 pointerdown 不用 click:手机上点画板,fabric 会把 click 拦掉,菜单就关不上
  document.addEventListener('pointerdown', e => {
    if (!menu.contains(e.target)) menu.classList.add('hidden');
  }, true);
  document.addEventListener('contextmenu', e => {
    if (!canvas.upperCanvasEl.contains(e.target)) menu.classList.add('hidden');
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') menu.classList.add('hidden'); });

  menu.querySelectorAll('button').forEach(btn => {
    btn.addEventListener('click', e => {
      // 染色按钮单独处理(不调 doContextAction)
      if (btn.classList.contains('ctx-color-dot')) {
        e.stopPropagation();
        tintActiveObject(btn.dataset.tint || null);
        menu.classList.add('hidden');
        return;
      }
      if (!btn.dataset.action) return;
      e.stopPropagation();
      doContextAction(btn.dataset.action);
      menu.classList.add('hidden');
    });
  });
}

// 给当前选中的对象染色(在外层加一个 ring,不污染原图)
function tintActiveObject(color) {
  const obj = canvas.getActiveObject();
  if (!obj) return;
  // 多选时遍历
  const targets = obj.type === 'activeSelection' ? obj._objects : [obj];
  targets.forEach(t => {
    if (!t.data) t.data = {};
    t.data.tintColor = color;
    // 给 group / image 类型加 stroke ring;line / shape 类型直接改 stroke
    if (color) {
      if (t.type === 'group' || t.type === 'image') {
        t.set('stroke', color);
        t.set('strokeWidth', 4);
        t.set('paintFirst', 'stroke');
      } else if (t.stroke != null) {
        if (!t.data._origStroke) t.data._origStroke = t.stroke;
        t.set('stroke', color);
      }
    } else {
      // 清除
      if (t.type === 'group' || t.type === 'image') {
        t.set('stroke', null);
        t.set('strokeWidth', 0);
      } else if (t.data._origStroke != null) {
        t.set('stroke', t.data._origStroke);
        delete t.data._origStroke;
      }
    }
  });
  canvas.requestRenderAll();
  recordState();
}

function doContextAction(action) {
  const obj = canvas.getActiveObject();
  if (!obj) return;

  if (action === 'duplicate') {
    obj.clone(clone => {
      clone.set({
        left: (obj.left || 0) + 20,
        top: (obj.top || 0) + 20,
      });
      // 副本必须用新 uid,否则切回合时配对会撞 key
      clone.set('data', { ...(obj.data || {}), uid: newUid() });
      canvas.add(clone);
      canvas.setActiveObject(clone);
      canvas.requestRenderAll();
    }, ['data']);
  } else if (action === 'setLabel') {
    setObjectLabel(obj);
  } else if (action === 'flipH') {
    obj.set('flipX', !obj.flipX);
    canvas.requestRenderAll();
    obj.fire('modified');
    canvas.fire('object:modified', { target: obj });
  } else if (action === 'flipV') {
    obj.set('flipY', !obj.flipY);
    canvas.requestRenderAll();
    obj.fire('modified');
    canvas.fire('object:modified', { target: obj });
  } else if (action === 'rotate90') {
    rotateSelected(90);
  } else if (action === 'rotateReset') {
    resetRotation();
  } else if (action === 'effectLarger') {
    adjustAbilityEffect(1.2);
  } else if (action === 'effectSmaller') {
    adjustAbilityEffect(1 / 1.2);
  } else if (action === 'saveLineup') {
    saveSelectedAsLineup();
  } else if (action === 'askAi') {
    askAiAboutSelection();
  } else if (action === 'front') {
    canvas.bringToFront(obj);
    canvas.fire('object:modified', { target: obj });
  } else if (action === 'forward') {
    canvas.bringForward(obj);
    canvas.fire('object:modified', { target: obj });
  } else if (action === 'backward') {
    canvas.sendBackwards(obj);
    canvas.fire('object:modified', { target: obj });
  } else if (action === 'back') {
    canvas.sendToBack(obj);
    // 把所有 callouts 重新沉到最底,确保不被压住
    canvas.getObjects()
      .filter(o => o.data && o.data.type === 'callout')
      .forEach(c => canvas.sendToBack(c));
    canvas.fire('object:modified', { target: obj });
  } else if (action === 'delete') {
    const wasAgent = obj.data && obj.data.type === 'agent';
    canvas.remove(obj);
    canvas.discardActiveObject();
    if (wasAgent) renumberAgents();
    canvas.requestRenderAll();
  }
}

// ================= LINEUP LIBRARY =================
function loadAllLineups() {
  try {
    const raw = localStorage.getItem(LINEUPS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

function saveAllLineups(all) {
  try { localStorage.setItem(LINEUPS_KEY, JSON.stringify(all)); } catch (e) { console.warn('lineups save failed', e); }
}

// ================= STRATEGY LIBRARY (v201 — 学 Icarus 的 schema versioning + migration) =================
//
// 旧 schema (LINEUPS_KEY = 'valoplant-lineups-v1'):
//   { mapId: [{ id, name, agent, objects, ... }, ...], ... }
//   — 一个 lineup = 一个画板快照,没有多页 / strategy 概念
//
// 新 schema (STRATEGIES_KEY = 'valoplant-strategies-v2'):
//   {
//     schemaVersion: 2,
//     strategies: [
//       {
//         id: 'strat_xxx',
//         name: 'A 攻完整套路',
//         mapId: 'ascent',
//         pages: [
//           { id: 'page_xxx', name: '开局', objects: [...] },  ← 老 lineup 即一个 page
//           { id: 'page_yyy', name: 'post-plant', objects: [...] },
//           ...
//         ],
//         folderId: null,                  // 文件夹分组(未来 UI 用)
//         createdAt: ISO timestamp,
//         lastEdited: ISO timestamp,
//         // 老 lineup 字段(type/site/agent/ability/...)上移到 strategy.metadata
//         metadata: { type, site, agent, ability, difficulty, tags, description, video, ai_score, ai_reasoning, starred },
//       },
//       ...
//     ],
//   }
//
// 关键设计(参考 Icarus StrategyData.versionNumber):
// - schemaVersion 写入数据本身(不是 localStorage key)→ 未来 v3 可以从 v2 继续迁
// - 旧 LINEUPS_KEY 数据不删,保留作为 fallback
// - migration 是纯函数,可重跑(idempotent)

const STRATEGIES_KEY = 'valoplant-strategies-v2';
const STRATEGY_SCHEMA_VERSION = 2;

function _newStrategyId() {
  return 'strat_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}
function _newPageId() {
  return 'page_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

// 把单条 v1 lineup 转成单页 strategy
function _migrateLineupToStrategy(lu, mapId) {
  const now = new Date().toISOString();
  return {
    id: _newStrategyId(),
    name: lu.name || '未命名',
    mapId,
    pages: [
      {
        id: _newPageId(),
        name: lu.name || '第 1 页',
        objects: lu.objects || [],
        objectCount: lu.objectCount || (lu.objects && lu.objects.length) || 0,
      },
    ],
    folderId: null,
    createdAt: lu.createdAt || now,
    lastEdited: lu.lastEdited || now,
    metadata: {
      type: lu.type || null,
      site: lu.site || null,
      agent: lu.agent || null,
      ability: lu.ability || null,
      difficulty: lu.difficulty || null,
      tags: lu.tags || [],
      description: lu.description || '',
      video: lu.video || null,
      ai_score: typeof lu.ai_score === 'number' ? lu.ai_score : null,
      ai_reasoning: lu.ai_reasoning || '',
      starred: !!lu.starred,
      aiCreated: !!lu.aiCreated,
      legacy_id: lu.id || null,       // 留存老 id 用于 dedup
    },
  };
}

// v1 → v2 migration:从 LINEUPS_KEY 读老结构 → 转 strategies 数组
function _migrateV1ToV2() {
  let v1 = {};
  try {
    const raw = localStorage.getItem(LINEUPS_KEY);
    v1 = raw ? JSON.parse(raw) : {};
  } catch { v1 = {}; }
  const strategies = [];
  for (const [mapId, lineups] of Object.entries(v1)) {
    if (!Array.isArray(lineups)) continue;
    for (const lu of lineups) {
      strategies.push(_migrateLineupToStrategy(lu, mapId));
    }
  }
  return {
    schemaVersion: STRATEGY_SCHEMA_VERSION,
    strategies,
    migratedAt: new Date().toISOString(),
    migratedFromKey: LINEUPS_KEY,
    migratedCount: strategies.length,
  };
}

function loadAllStrategies() {
  try {
    const raw = localStorage.getItem(STRATEGIES_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      // future-proof:schemaVersion 检测,> 2 时跑后续 migration
      if (data && data.schemaVersion === STRATEGY_SCHEMA_VERSION && Array.isArray(data.strategies)) {
        return data;
      }
    }
  } catch {}
  // 未初始化 / schema 不匹配 → 从 v1 迁
  const migrated = _migrateV1ToV2();
  saveAllStrategies(migrated);
  if (migrated.migratedCount) {
    console.log(`📚 Strategy migration: v1 → v2，共 ${migrated.migratedCount} 个老 lineup 迁为单页 strategy`);
  }
  return migrated;
}

function saveAllStrategies(data) {
  try {
    const payload = {
      schemaVersion: STRATEGY_SCHEMA_VERSION,
      strategies: data.strategies || [],
      migratedAt: data.migratedAt || null,
      migratedFromKey: data.migratedFromKey || null,
      lastSavedAt: new Date().toISOString(),
    };
    localStorage.setItem(STRATEGIES_KEY, JSON.stringify(payload));
    return true;
  } catch (e) {
    console.warn('strategies save failed', e);
    return false;
  }
}

function getStrategiesForMap(mapId) {
  if (!mapId) return [];
  const data = loadAllStrategies();
  return data.strategies.filter(s => s.mapId === mapId);
}

function findStrategyById(id) {
  if (!id) return null;
  const data = loadAllStrategies();
  return data.strategies.find(s => s.id === id) || null;
}

function upsertStrategy(strategy) {
  const data = loadAllStrategies();
  const idx = data.strategies.findIndex(s => s.id === strategy.id);
  if (idx >= 0) {
    data.strategies[idx] = { ...strategy, lastEdited: new Date().toISOString() };
  } else {
    data.strategies.push({ ...strategy, lastEdited: new Date().toISOString() });
  }
  return saveAllStrategies(data);
}

function deleteStrategy(id) {
  const data = loadAllStrategies();
  const before = data.strategies.length;
  data.strategies = data.strategies.filter(s => s.id !== id);
  if (data.strategies.length < before) {
    return saveAllStrategies(data);
  }
  return false;
}

// 启动时触发一次 migration(异步,不阻塞 init)
setTimeout(() => {
  try { loadAllStrategies(); } catch (e) { console.warn('strategy init failed', e); }
}, 100);

// v187: 公共 lineup 库(从 lineups_seed.json 自动加载,4075 条 valoplant.gg 公开数据)
// 按地图名分桶,合并到 getCurrentMapLineups 结果里(标 source='valoplant.gg')
let _publicLineupsByMap = null;  // { 'Ascent': [...], 'Bind': [...], ... }

let _lineupSeedIn = null;
const loadPublicLineupSeed = () => _lineupSeedIn ||= fetchLineupSeed();
async function fetchLineupSeed() {
  try {
    const res = await fetch('./assets/data/lineups_seed.json');
    if (!res.ok) return (_publicLineupsByMap = {});
    const data = await res.json();
    const byMap = {};
    for (const lu of (data.lineups || [])) {
      const m = (lu.map || '').toLowerCase();
      if (!m) continue;
      (byMap[m] || (byMap[m] = [])).push(lu);
    }
    _publicLineupsByMap = byMap;
    console.log(`📚 公共 Lineup 库：${data.lineups?.length || 0} 条，${Object.keys(byMap).length} 张地图`);
    return byMap;
  } catch (e) {
    console.warn('lineups_seed.json 加载失败：', e.message);
    return (_publicLineupsByMap = {});
  }
}

// Lineup 里记的特工 → 本地特工数据(对不上返回 null)。
// 自己存的 Lineup 记的是 uuid + 英文名;公共库(valoplant.gg 抓来的)记的是对方站内的数字 id + 一个中文名,
// 以前直接拿那个名字拼头像路径,所以全是 404。对照表来自 scripts/scrape 的转换脚本,已用视频标题逐个核过。
const VALOPLANT_AGENT_ID = {
  10: 'Brimstone', 20: 'Cypher', 40: 'Killjoy', 60: 'Phoenix', 70: 'Raze', 90: 'Sage', 100: 'Sova', 110: 'Viper',
  130: 'Yoru', 150: 'KAY/O', 180: 'Fade', 190: 'Harbor', 200: 'Gekko', 210: 'Deadlock', 240: 'Vyse', 280: 'Iso',
};
function lineupAgent(ref) {
  if (!ref) return null;
  const en = VALOPLANT_AGENT_ID[ref.id] || ref.name;
  return state.agents.find(a => a.uuid === ref.id || a.displayName === en) || null;
}
function agentIconURL(a) { return `${ASSETS}/agents/${SAFE(a.displayName)}_displayIcon.png`; }

// 公共库的条目:只有站位、落点、技能和视频,没有画板对象
const isPublicLineup = lu => lu.source === 'valoplant.gg' && !(lu.objects && lu.objects.length);

function getCurrentMapLineups() {
  if (!state.currentMapId) return [];
  const all = loadAllLineups();
  const userLineups = all[state.currentMapId] || [];
  // v187: 合并公共 lineup 库(自己标过星的那几条已经在自己名下,不重复列)
  const mapName = (state.currentMapName || state.currentMapId || '').toLowerCase();
  const own = new Set(userLineups.map(l => l.id));
  const publicLineups = ((_publicLineupsByMap && _publicLineupsByMap[mapName]) || []).filter(l => !own.has(l.id));
  return [...userLineups, ...publicLineups];
}

function saveLineupForCurrentMap(lineups) {
  if (!state.currentMapId) return;
  const all = loadAllLineups();
  // 传进来的是合并后的清单,公共库的几百条不往自己名下写,除非标了星或打过分。
  // (以前整份写进去:存一条自己的,库里就多出几百条重复的,越存越多)
  all[state.currentMapId] = lineups.filter(l => !isPublicLineup(l) || l.starred || l.ai_score != null);
  saveAllLineups(all);
}

// ———— 公共 Lineup 画到板上 ————
// 公共库 4075 条每条都带站位、落点、技能和视频时间点,坐标是 valoplant.gg 自己那张小地图上的 0–1 坐标;它的小地图裁切和朝向跟我们的不一样。
// 下面这组换算是拿每张图全部站位点和我们小地图的可走区域拟合出来的,朝向都正好是 90° 的整数倍。
// 再拿标题里写明点位的 474 条单独验过(写着「A site」的,落点是不是真在 A 点):94% 对得上;不换算的话,转过向的那几张图只有 0–35%。
// 所以它是「大致在这儿」,不是官方坐标。值:[转几个 90°, 横缩放, 纵缩放, 横移, 纵移]。核对脚本:交接/工具/lineup-fit.mjs
const LU_FIT = {
  Abyss: [3, 0.910, 0.970, 0.004, 0.015], Ascent: [3, 0.931, 0.958, -0.002, -0.029], Bind: [0, 0.958, 0.946, 0.025, -0.014],
  Breeze: [0, 1.006, 0.973, -0.002, -0.020], Corrode: [3, 0.950, 0.967, 0.010, 0.004], Fracture: [0, 0.965, 0.890, -0.030, 0],
  Haven: [3, 0.860, 0.971, 0.002, -0.002], Icebox: [1, 0.961, 0.988, 0.040, -0.015], Lotus: [0, 0.913, 0.931, -0.010, 0.010],
  Pearl: [0, 1.012, 0.883, -0.005, -0.007], Split: [3, 0.921, 0.964, -0.026, 0.010], Sunset: [0, 1.008, 0.970, 0.006, -0.005],
};
// 对方的技能编号 = 特工编号 + 1/2/3/4,正好是 C / Q / E / X(拿标题里写明技能的条目逐个特工核过)
const LU_SLOT = { 1: 'Grenade', 2: 'Ability1', 3: 'Ability2', 4: 'Ultimate' };
// 抓来的「类型」大多笼统写成了布置(3213 条),按技能本身重新归类,筛选才有用
const LU_KIND = {
  12: 'molly', 22: 'setup', 23: 'recon', 41: 'molly', 63: 'flash', 71: 'setup', 73: 'molly', 92: 'setup', 102: 'molly', 103: 'recon',
  111: 'molly', 112: 'smoke', 114: 'smoke', 132: 'flash', 133: 'setup', 151: 'molly', 152: 'flash', 153: 'recon', 182: 'setup', 183: 'recon',
  192: 'smoke', 201: 'molly', 203: 'flash', 211: 'setup', 213: 'setup', 241: 'molly', 281: 'setup',
};
const LU_TYPE_LABEL_ZH = { smoke: '烟雾', flash: '闪光', molly: '伤害', recon: '侦察', setup: '布置' };

function luFitPoint(mapName, p) {
  const f = LU_FIT[mapName];
  if (!f || !p || !isFinite(p.x) || !isFinite(p.y)) return null;
  let x = p.x - 0.5, y = p.y - 0.5;
  for (let i = 0; i < f[0]; i++) [x, y] = [-y, x];
  return [x * f[1] + 0.5 + f[3], y * f[2] + 0.5 + f[4]];
}
// 离某个点最近的报点
function calloutNear(map, p) {
  if (!map || !map.callouts || !p) return null;
  let best = null, bd = 0.14;    // 太远就不硬安一个名字
  map.callouts.forEach(c => {
    if (!c.location || !c.regionName) return;
    const [x, y] = calloutNorm(map, c), d = Math.hypot(x - p[0], y - p[1]);
    if (d < bd) { bd = d; best = c; }
  });
  return best;
}
function calloutLabel(c) {
  if (!c) return '';
  const zone = c.superRegionName || '';
  const full = /^([ABC]|Mid)$/.test(zone) ? `${zone} ${c.regionName}` : c.regionName;
  if (state.lang !== 'zh-CN') return full;
  const zh = translateCallout(full);
  const name = zh === '（尚无标准译名）' ? full : zh.replace(/^中路 /, '中路');
  return ({ 'Attacker Side': '进攻方', 'Defender Side': '防守方' }[zone] || '') + name;
}

// 一条 Lineup 在界面上要用到的东西,自己存的和公共库的都整理成同一个样子
const _luMeta = new WeakMap();
function luMeta(lu) {
  if (_luMeta.has(lu)) return _luMeta.get(lu);
  const pub = isPublicLineup(lu), agent = lineupAgent(lu.agent);
  const map = pub ? state.maps.find(m => m.displayName === lu.map) : state.currentMap;
  const slot = pub ? LU_SLOT[(lu.ability || {}).id - lu.agent.id] : lu.ability && lu.ability.slot;
  const at = (own, his) => pub ? luFitPoint(lu.map, his) : own && lu.canvasW ? [own.x / lu.canvasW, own.y / (lu.canvasH || lu.canvasW)] : null;
  const stand = at(lu.standPos, lu.agent_position_norm), land = at(lu.landPos, lu.ability_position_norm);
  const from = calloutNear(map, stand), to = calloutNear(map, land);
  const v = lu.video || {};
  const m = {
    pub, agent, stand, land, from, to,
    ability: (agent && slot && agent.abilities.find(b => b.slot === slot)) || null,
    kind: (pub && LU_KIND[(lu.ability || {}).id]) || lu.type || 'setup',
    side: pub ? lu.site || '' : '',
    site: pub ? (to && to.superRegionName) || '' : lu.site || '',
    diff: Math.min(5, Math.max(1, Math.round(+lu.difficulty) || 3)),
    video: safeVideoURL(lu.videoUrl) || (v.youtube_id ? `https://www.youtube.com/watch?v=${v.youtube_id}${v.timestamp_sec ? '&t=' + v.timestamp_sec : ''}` : ''),
    time: v.timestamp_sec ? `${Math.floor(v.timestamp_sec / 60)}:${String(v.timestamp_sec % 60).padStart(2, '0')}` : '',
  };
  _luMeta.set(lu, m);
  return m;
}
// 视频地址可能是别人那份库里带进来的:只认网址和 B 站的 BV 号,别的(比如 javascript:)一律不要
function safeVideoURL(u) {
  u = String(u || '').trim();
  if (/^BV\w+$/i.test(u)) return 'https://www.bilibili.com/video/' + u;
  if (/^https?:\/\//i.test(u)) return u;
  return /^[\w-]+(\.[\w-]+)+\//.test(u) ? 'https://' + u : '';
}
const luColor = m => m.agent ? roleColor(m.agent) : '#8e8e93';
const luRoute = m => [calloutLabel(m.from), calloutLabel(m.to)].filter(Boolean).join(' → ');
const luWhat = m => [m.agent ? nameOf(m.agent) : '', m.ability ? nameOf(m.ability) : ''].filter(Boolean).join(' · ');

let _luSel = null, _luPins = false, _luShown = [];
function luLayer() {
  let svg = document.getElementById('luLayer');
  if (svg) return svg;
  svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.id = 'luLayer';
  canvas.wrapperEl.appendChild(svg);
  const hit = e => { const g = e.target.closest('[data-lu]'); return g && _luShown.find(l => l.id === g.dataset.lu); };
  svg.addEventListener('click', e => { const lu = hit(e); if (lu) selectLineup(lu, true); });
  // 画板缩放、平移时跟着走
  canvas.on('after:render', () => {
    const g = svg.firstElementChild, m = `matrix(${canvas.viewportTransform.join(' ')})`;
    if (g && g.getAttribute('transform') !== m) g.setAttribute('transform', m);
  });
  return svg;
}
// 浮在画板上面的一层 SVG,不进画板对象:不会被存进战术、撤销或导出的图里
function drawLuLayer() {
  if (!canvas) return;
  const svg = luLayer(), L = canvas.getWidth(), k = boardK(), pt = p => p.map(v => v * L);
  const arc = m => {    // 一道往上拱的弧,像真的扔出去
    const [x1, y1] = pt(m.stand), [x2, y2] = pt(m.land), dx = x2 - x1, dy = y2 - y1;
    let ox = dy * 0.18, oy = -dx * 0.18;
    if (oy > 0) { ox = -ox; oy = -oy; }
    return `M${x1.toFixed(1)} ${y1.toFixed(1)}Q${((x1 + x2) / 2 + ox).toFixed(1)} ${((y1 + y2) / 2 + oy).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  };
  let html = '';
  if (_luPins) html += _luShown.map(lu => {
    const m = luMeta(lu);
    if (!m.stand || !m.land || lu === _luSel) return '';
    const [x, y] = pt(m.land);
    return `<g class="lu-pin" data-lu="${escapeHTML(lu.id)}" style="--rc:${luColor(m)}"><title>${escapeHTML(luWhat(m) + '  ' + luRoute(m))}</title><path d="${arc(m)}" stroke-width="${1.1 * k}"/><circle cx="${x}" cy="${y}" r="${2.6 * k}"/><circle class="lu-hit" cx="${x}" cy="${y}" r="${8 * k}"/></g>`;
  }).join('');
  if (_luSel) {
    const m = luMeta(_luSel), [sx, sy] = pt(m.stand), [lx, ly] = pt(m.land), d = arc(m), r = 17 * k, q = 15 * k;
    html += `<g class="lu-on" style="--rc:${luColor(m)}">
      <path class="lu-glow" d="${d}" stroke-width="${9 * k}"/><path class="lu-line" d="${d}" stroke-width="${2.6 * k}" stroke-dasharray="${7 * k} ${7 * k}" style="--dash:${-14 * k}px"/>
      <circle class="lu-ping" cx="${lx}" cy="${ly}" r="${q}" stroke-width="${2 * k}"/>
      <clipPath id="luClip"><circle cx="${sx}" cy="${sy}" r="${r}"/></clipPath>
      <circle class="lu-back" cx="${sx}" cy="${sy}" r="${r}"/>${m.agent ? `<image href="${agentIconURL(m.agent)}" x="${sx - r}" y="${sy - r}" width="${2 * r}" height="${2 * r}" clip-path="url(#luClip)"/>` : ''}<circle class="lu-ring" cx="${sx}" cy="${sy}" r="${r}" stroke-width="${2.4 * k}"/>
      <circle class="lu-back" cx="${lx}" cy="${ly}" r="${q}"/>${m.agent && m.ability ? `<image href="${abilityIconURL(m.agent, m.ability)}" x="${lx - q * 0.66}" y="${ly - q * 0.66}" width="${q * 1.32}" height="${q * 1.32}"/>` : ''}<circle class="lu-ring" cx="${lx}" cy="${ly}" r="${q}" stroke-width="${2.4 * k}"/>
    </g>`;
  }
  svg.setAttribute('viewBox', `0 0 ${L} ${L}`);
  svg.innerHTML = `<g transform="matrix(${canvas.viewportTransform.join(' ')})">${html}</g>`;
  svg.classList.toggle('dim', !!_luSel);
  svg.classList.toggle('many', _luShown.length > 60);    // 太多时只留落点,弧线等指到了再出来
}

function selectLineup(lu, fromMap = false) {
  const m = luMeta(lu);
  if (!m.stand || !m.land) { openLineupDetail(lu); return; }
  if (_luSel && _luSel.id === lu.id) { clearLineupPreview(); return; }
  _luSel = lu;
  canvas.discardActiveObject(); canvas.requestRenderAll();
  drawLuLayer();
  const bar = document.getElementById('luBar');
  bar.style.setProperty('--rc', luColor(m));
  bar.innerHTML = `
    ${m.agent ? `<img src="${agentIconURL(m.agent)}" alt="">` : ''}
    <span class="lu-bar-txt"><b>${escapeHTML(luWhat(m) || lu.name)}</b><small>${escapeHTML([m.side, luRoute(m)].filter(Boolean).join(' · '))}</small></span>
    ${m.video ? `<button class="btn" type="button" data-op="video">${ic('video')}<span class="lbl">视频${m.time ? ' ' + m.time : ''}</span></button>` : ''}
    <button class="btn btn-main" type="button" data-op="place">放到画板</button>
    <button class="x-btn" type="button" data-op="close" aria-label="关闭">${ic('x')}</button>`;
  bar.onclick = e => {
    const op = e.target.closest('[data-op]')?.dataset.op;
    if (op === 'video') openLineupDetail(lu); else if (op === 'place') placeLineup(lu); else if (op === 'close') clearLineupPreview();
  };
  bar.classList.remove('hidden');
  document.querySelectorAll('.lineup-card').forEach(c => c.classList.toggle('on', c.dataset.lu === String(lu.id)));
  if (fromMap) document.querySelector('.lineup-card.on')?.scrollIntoView({ block: 'nearest' });
}
function clearLineupPreview() {
  _luSel = null;
  document.getElementById('luBar')?.classList.add('hidden');
  document.querySelectorAll('.lineup-card.on').forEach(c => c.classList.remove('on'));
  if (canvas && document.getElementById('luLayer')) drawLuLayer();
}

// 公共 Lineup 放成真正的棋子:特工、技能、一条瞄准线
async function placeLineup(lu) {
  const m = luMeta(lu);
  if (!m.stand || !m.land || !m.agent) return;
  await boardSettled();
  const back = canvasUndo(), L = canvas.getWidth(), at = p => p.map(v => v * L);
  const line = makeArrow(...at(m.stand), ...at(m.land), luColor(m));
  line._objects[0].set('strokeDashArray', [7, 6]);
  canvas.add(line);
  addAgentToken(m.agent, ...at(m.stand));
  if (m.ability) addAbilityToken(m.agent, m.ability, ...at(m.land));
  clearLineupPreview();
  showToast(`放好了：${luWhat(m)}`, { action: '撤销', run: back });
}

async function saveSelectedAsLineup() {
  const active = canvas.getActiveObject();
  if (!active) return;
  // 收集所有要保存的对象(group selection → children;单对象 → 自己)
  let objs;
  if (active.type === 'activeSelection') {
    objs = active._objects.slice();
  } else {
    objs = [active];
  }
  objs = objs.filter(o => !o.data || (o.data.type !== 'callout' && o.data.type !== 'trail'));
  if (!objs.length) return;

  // 自动从 ability 名推断 type
  const _abilityName = (() => {
    const ab = objs.find(o => o.data && o.data.type === 'ability');
    return ab ? (ab.data.abilityName || '').toLowerCase() : '';
  })();
  const guessedType = guessLineupType(_abilityName);
  const f = await askForm({
    title: '存成 Lineup', lead: `选中的 ${objs.length} 个对象会一起存下，以后在右栏点一下就能放回画板。`,
    fields: [
      { name: 'name', label: '名字', value: '', placeholder: '比如：A 点默认下包后的火' },
      { name: 'type', label: '类型', value: guessedType, options: Object.entries(LU_TYPE_LABEL_ZH) },
      { name: 'site', label: '点位', value: '', options: [['', '不限'], ['A', 'A'], ['B', 'B'], ['C', 'C'], ['Mid', '中路']] },
      { name: 'difficulty', label: '难度', value: 3, options: [1, 2, 3, 4, 5].map(n => [n, String(n)]) },
      { name: 'description', label: '说明', value: '', placeholder: '可不填' },
      { name: 'videoUrl', label: '视频链接', value: '', type: 'url', placeholder: 'YouTube / B 站，可不填' },
      { name: 'tags', label: '标签', value: '', placeholder: '用逗号分开，可不填' },
    ],
    ok: '存进库里',
  });
  if (!f) return;
  const trimmed = f.name.trim() || `未命名 ${new Date().toLocaleString()}`;
  const lu_type = f.type || guessedType, lu_site = f.site || '', lu_diff = +f.difficulty || 3, lu_desc = f.description.trim(), lu_video = f.videoUrl.trim();
  const lu_tags = f.tags.split(/[,，]/).map(t => t.trim()).filter(Boolean).slice(0, 8);

  // 关键:打散 ActiveSelection 让所有子对象的 left/top 变回画布绝对坐标
  // (fabric.discardActiveObject 内部会自动 transform 子对象坐标)
  if (active.type === 'activeSelection') {
    canvas.discardActiveObject();
    canvas.requestRenderAll();
  }

  // 现在 objs[i].left/top 都是画布绝对坐标,直接序列化
  const serialized = objs.map(o => {
    const json = o.toObject(['data']);
    if (json.data) json.data = { ...json.data, uid: newUid() };
    return json;
  });

  // 扫描 agent / ability token
  const agentObj = objs.find(o => o.data && o.data.type === 'agent');
  const agentInfo = agentObj ? {
    id: agentObj.data.agentId,
    name: agentObj.data.agentName,
    role: agentObj.data.role || 'Unknown',
  } : null;
  const abilityObj = objs.find(o => o.data && o.data.type === 'ability');
  const abilityInfo = abilityObj ? {
    agentId: abilityObj.data.agentId,
    slot: abilityObj.data.abilitySlot,
    name: abilityObj.data.abilityName,
  } : null;

  // Lineup 核心:站位 / 落点(已是绝对坐标)
  const standPos = agentObj ? { x: agentObj.left, y: agentObj.top } : null;
  const landPos  = abilityObj ? { x: abilityObj.left, y: abilityObj.top } : null;

  // 自动插入紫色虚线(瞄准辅助线),valoplant 标志视觉
  if (standPos && landPos) {
    const rc = (agentInfo && (ROLE_COLORS[agentInfo.role] || {}).color) || '#a78bfa';
    serialized.unshift({
      type: 'line',
      x1: standPos.x, y1: standPos.y, x2: landPos.x, y2: landPos.y,
      left: Math.min(standPos.x, landPos.x), top: Math.min(standPos.y, landPos.y),
      stroke: rc, strokeWidth: 2.5, strokeDashArray: [6, 4],
      strokeLineCap: 'round',
      fill: '',
      data: { type: 'arrow', uid: newUid(), isAimLine: true },
    });
  }

  const lineup = {
    id: newUid(),
    name: trimmed,
    agent: agentInfo,
    ability: abilityInfo,
    standPos, landPos,
    objects: serialized,
    objectCount: serialized.length,
    canvasW: canvas.getWidth(),
    canvasH: canvas.getHeight(),
    savedAt: Date.now(),
    // strats.gg 风格元数据
    type: lu_type, site: lu_site, difficulty: lu_diff,
    description: lu_desc, videoUrl: lu_video, tags: lu_tags,
  };
  const all = getCurrentMapLineups();
  all.unshift(lineup);
  saveLineupForCurrentMap(all);
  refreshLineupList();
  showToast(`存好了：「${trimmed}」`);
}

let _lineupFilter = 'all';
let _lineupTypeFilter = 'all';
let _lineupSiteFilter = 'all';
let _lineupSideFilter = 'all';
let _lineupSearch = '';
let _lineupStarOnly = false;

function toggleLineupStar(id) {
  const list = getCurrentMapLineups();
  const i = list.findIndex(x => String(x.id) === String(id));
  if (i < 0) return;
  list[i] = { ...list[i], starred: !list[i].starred };   // 公共库那份原件不动,标星的是自己名下的一份
  saveLineupForCurrentMap(list);
  refreshLineupList();
}

function setupLineupIO() {
  const expBtn = document.getElementById('exportLineupsBtn');
  const impBtn = document.getElementById('importLineupsBtn');
  const fileInput = document.getElementById('importLineupsFile');
  if (!expBtn) return;
  expBtn.addEventListener('click', exportCurrentMapLineups);
  impBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', e => {
    const f = e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = ev => importLineupsFromText(ev.target.result);
    reader.readAsText(f);
    e.target.value = '';
  });
}

function exportCurrentMapLineups() {
  const lineups = getCurrentMapLineups().filter(l => !isPublicLineup(l) || l.starred);
  if (!lineups.length) { showToast('这张图上还没有自己存的或标过星的 Lineup'); return; }
  const payload = {
    type: 'valoplant-lineups',
    version: 1,
    mapId: state.currentMapId,
    mapName: state.currentMapName,
    exportedAt: new Date().toISOString(),
    lineups,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().slice(0, 10);
  download(url, `lineups-${state.currentMapName || 'map'}-${stamp}.json`);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  showToast(`已导出 ${lineups.length} 条 Lineup`);
}

async function importLineupsFromText(text) {
  let data;
  try { data = JSON.parse(text); }
  catch (e) { showToast('JSON 解析失败'); return; }
  if (!data || data.type !== 'valoplant-lineups' || !Array.isArray(data.lineups)) {
    showToast('文件不是有效的 Lineup 导出格式'); return;
  }
  // 警告:地图不匹配
  if (data.mapId && state.currentMapId && data.mapId !== state.currentMapId) {
    const from = state.maps.find(m => m.uuid === data.mapId);
    if (!await askConfirm('地图对不上', { detail: `这份是在「${from ? nameOf(from) : data.mapName || data.mapId}」上存的，现在开着的是「${nameOf(state.currentMap)}」，位置会不对。`, ok: '仍然导入' })) return;
  }
  // 给每个导入的 lineup 分配新 id,避免与本地撞
  const cur = getCurrentMapLineups();
  const incoming = data.lineups.map(l => ({ ...l, id: newUid() }));
  const merged = incoming.concat(cur);  // 新导入的排前面
  saveLineupForCurrentMap(merged);
  refreshLineupList();
  showToast(`已导入 ${incoming.length} 条 Lineup`);
}

function setupLineupFilter() {
  document.querySelectorAll('#lineupRoleFilter .role-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      const role = btn.dataset.role;
      if (!role) return;     // 标星那颗单独管
      _lineupFilter = role;
      document.querySelectorAll('#lineupRoleFilter .role-chip[data-role]').forEach(b => b.classList.toggle('active', b === btn));
      refreshLineupList();
    });
  });
  const list = document.getElementById('lineupList');
  list.addEventListener('click', onLineupClick);
  document.getElementById('lineupPinsBtn').addEventListener('click', e => {
    _luPins = !_luPins;
    e.currentTarget.classList.toggle('active', _luPins);
    drawLuLayer();
    if (_luPins && _luShown.length) showToast(`把筛出来的 ${_luShown.length} 条铺到图上了，点落点看是哪条`);
  });
  const searchInput = document.getElementById('lineupSearch');
  if (searchInput) {
    searchInput.addEventListener('input', e => {
      _lineupSearch = (e.target.value || '').trim().toLowerCase();
      refreshLineupList();
    });
  }
  const starFilter = document.getElementById('lineupStarFilter');
  if (starFilter) {
    starFilter.addEventListener('click', () => {
      _lineupStarOnly = !_lineupStarOnly;
      starFilter.classList.toggle('active', _lineupStarOnly);
      refreshLineupList();
    });
  }
}

const LINEUP_PAGE = 120;
let _lineupLimit = LINEUP_PAGE, _lineupQuery = '';

function refreshLineupList() {
  const list = document.getElementById('lineupList');
  const count = document.getElementById('lineupCount');
  if (!list) return;
  const all = getCurrentMapLineups();
  const words = _lineupSearch.split(/\s+/).filter(Boolean);
  const lineups = all.filter(l => {
    const m = luMeta(l);
    if (_lineupStarOnly && !l.starred) return false;
    if (_lineupFilter !== 'all' && (!m.agent || roleOf(m.agent) !== _lineupFilter)) return false;
    if (_lineupTypeFilter !== 'all' && m.kind !== _lineupTypeFilter) return false;
    if (_lineupSiteFilter !== 'all' && m.site.toUpperCase() !== _lineupSiteFilter.toUpperCase()) return false;
    if (_lineupSideFilter !== 'all' && m.side !== _lineupSideFilter) return false;
    if (words.length) {
      const hay = [
        l.name, l.description, l.site, m.site, m.side, LU_TYPE_LABEL_ZH[m.kind], luWhat(m), luRoute(m),
        m.agent && m.agent.displayName, m.ability && m.ability.displayName, m.from && m.from.regionName, m.to && m.to.regionName,
        ...(Array.isArray(l.tags) ? l.tags : []),
      ].filter(Boolean).join(' ').toLowerCase();
      if (!words.every(w => hay.includes(w))) return false;
    }
    return true;
  })
  // 标星的排在前面(稳定排序)
  .sort((a, b) => (b.starred ? 1 : 0) - (a.starred ? 1 : 0));
  _luShown = lineups;
  count.textContent = all.length ? (lineups.length === all.length ? `${all.length}` : `${lineups.length} / ${all.length}`) : '';
  ensureLineupExtraFilters();
  const query = [state.currentMapId, _lineupFilter, _lineupTypeFilter, _lineupSiteFilter, _lineupSideFilter, _lineupSearch, _lineupStarOnly].join('|');
  if (query !== _lineupQuery) { _lineupQuery = query; _lineupLimit = LINEUP_PAGE; list.scrollTop = 0; }   // 换了条件才回到顶上;标个星不跳
  if (_luPins) drawLuLayer();
  if (!lineups.length) {
    const noMatch = state.lang === 'en-US' ? 'No lineup in current filter'
      : state.lang === 'ja-JP' ? '現在のフィルタにLineupがありません'
      : '这个条件下没有 Lineup';
    list.innerHTML = `<div class="hint">${escapeHTML(all.length ? noMatch : t('lineupHint'))}</div>`;
    return;
  }
  const rest = lineups.length - _lineupLimit;
  list.innerHTML = lineups.slice(0, _lineupLimit).map(lineupCardHTML).join('')
    + (rest > 0 ? `<button type="button" class="more-row" data-op="more">再看 ${Math.min(rest, LINEUP_PAGE)} 条（还有 ${rest} 条）</button>` : '');
}

function lineupCardHTML(lu) {
  const m = luMeta(lu), route = luRoute(m), what = luWhat(m);
  // 公共库的标题是一整条视频的名字,几十条都一样,没法区分;换成「谁的哪个技能、从哪到哪」,原标题放悬停提示里
  const title = m.pub ? what || lu.name : lu.name;
  const sub = m.pub ? route : [what, route].filter(Boolean).join(' · ');
  const icon = m.agent && m.ability ? abilityIconURL(m.agent, m.ability) : m.agent ? agentIconURL(m.agent) : '';
  const tags = !m.pub && Array.isArray(lu.tags) ? lu.tags.slice(0, 2).map(tag => `<span class="tag">${escapeHTML(tag)}</span>`).join('') + (lu.tags.length > 2 ? `<span class="tag">+${lu.tags.length - 2}</span>` : '') : '';
  const own = m.pub ? '' : `<span class="tag">${escapeHTML(LU_TYPE_LABEL_ZH[m.kind] || m.kind)}</span>${lu.site ? `<span class="tag">${escapeHTML(lu.site)}</span>` : ''}<span class="lu-diff" title="难度 ${m.diff} / 5">${'<i></i>'.repeat(m.diff)}</span>${tags}`;
  const score = typeof lu.ai_score === 'number' && lu.ai_score >= 0 ? `<span class="tag tag-ai" title="AI 评分${lu.ai_reasoning ? ':' + escapeHTML(lu.ai_reasoning).slice(0, 80) : ''}">AI ${lu.ai_score}/10</span>` : '';
  const tip = [m.pub ? lu.name : '', lu.description, m.pub ? '' : lu.videoUrl].filter(Boolean).join('\n');
  return `<div class="lineup-card ${_luSel && _luSel.id === lu.id ? 'on' : ''}" data-lu="${escapeHTML(String(lu.id))}" style="--rc:${luColor(m)}"${tip ? ` title="${escapeHTML(tip)}"` : ''}>
    <span class="lu-ico ${m.ability ? '' : 'face'}">${icon ? `<img src="${icon}" alt="" loading="lazy">` : ''}</span>
    <span class="lineup-body"><b class="lineup-name">${escapeHTML(title)}</b>${sub ? `<span class="lineup-sub">${escapeHTML(sub)}</span>` : ''}${own || score ? `<span class="lineup-tags">${own}${score}</span>` : ''}</span>
    ${m.side ? `<span class="lu-side">${t({ 进攻: 'atk', 防守: 'def' }[m.side] || m.side)}</span>` : ''}
    <span class="lineup-act">
      ${m.pub ? '' : `<button type="button" data-op="del" title="删除" aria-label="删除">${ic('trash')}</button>`}
      <button type="button" data-op="info" title="${m.video ? '看视频和说明' : '详情'}" aria-label="详情">${ic(m.video ? 'video' : 'doc')}</button>
      <button type="button" data-op="star" class="${lu.starred ? 'on' : ''}" title="标星" aria-label="标星">${ic('star')}</button>
    </span>
  </div>`;
}

// 一个监听管整张列表(以前每条绑三个,687 条就是两千多个)
function onLineupClick(e) {
  const op = e.target.closest('[data-op]')?.dataset.op;
  if (op === 'more') { _lineupLimit += LINEUP_PAGE; refreshLineupList(); return; }
  const card = e.target.closest('.lineup-card');
  const lu = card && _luShown.find(l => String(l.id) === card.dataset.lu);
  if (!lu) return;
  if (op === 'star') toggleLineupStar(lu.id);
  else if (op === 'info') openLineupDetail(lu);
  else if (op === 'del') {
    const before = getCurrentMapLineups();
    saveLineupForCurrentMap(before.filter(l => l.id !== lu.id));
    refreshLineupList();
    showToast(`删掉了「${lu.name}」`, { action: '撤销', run: () => { saveLineupForCurrentMap(before); refreshLineupList(); } });
  }
  else if (e.shiftKey && luMeta(lu).video) window.open(luMeta(lu).video, '_blank');
  else applyLineup(lu);
}

// Lineup 详情 modal:大头像 + 元数据 + 描述 + 嵌入视频 + 应用按钮
function openLineupDetail(lu) {
  let m = document.getElementById('lineupDetail');
  if (!m) {
    m = document.createElement('div');
    m.id = 'lineupDetail';
    m.className = 'modal hidden';
    m.innerHTML = `
      <div class="modal-bg" data-close></div>
      <div class="modal-card lu-detail">
        <header class="modal-header"><div id="lineupDetailHead" class="lu-detail-head"></div><button class="x-btn" data-close aria-label="关闭">${ic('x')}</button></header>
        <div class="modal-body" id="lineupDetailBody"></div>
      </div>`;
    document.body.appendChild(m);
    m.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', () => {
      m.classList.add('hidden');
      m.querySelector('#lineupDetailBody').innerHTML = '';   // 连播放器一起拿掉,不然关了还在响
    }));
  }
  const x = luMeta(lu), video = x.video;
  m.style.setProperty('--rc', luColor(x));
  m.querySelector('#lineupDetailHead').innerHTML = `
    ${x.agent ? `<img src="${agentIconURL(x.agent)}" alt="">` : ''}
    <span><b>${escapeHTML(x.pub ? luWhat(x) || lu.name : lu.name)}</b><small>${escapeHTML([x.pub ? '' : luWhat(x), x.side, luRoute(x)].filter(Boolean).join(' · '))}</small></span>`;
  m.querySelector('#lineupDetailBody').innerHTML = `
    ${renderVideoEmbed(video)}
    ${lu.description ? `<p class="lu-desc">${escapeHTML(lu.description)}</p>` : ''}
    <div class="lu-facts">
      <span class="tag">${escapeHTML(LU_TYPE_LABEL_ZH[x.kind] || x.kind)}</span>
      ${x.site && !x.pub ? `<span class="tag">${escapeHTML(x.site)}</span>` : ''}
      ${x.pub ? '' : `<span class="lu-diff" title="难度 ${x.diff} / 5">${'<i></i>'.repeat(x.diff)}</span>`}
      ${(lu.tags || []).map(tag => `<span class="tag">${escapeHTML(tag)}</span>`).join('')}
      ${x.pub ? `<small>${escapeHTML(lu.name)} · 数据来自 valoplant.gg，视频版权归原作者。位置是换算过来的，以视频为准</small>` : ''}
    </div>
    <div class="lu-detail-foot">
      ${video ? `<a class="btn" href="${escapeHTML(video)}" target="_blank" rel="noopener">${ic('expand')}新窗口看</a>` : ''}
      <button id="luDetailApply" class="btn btn-main" type="button">放到画板</button>
    </div>`;
  m.classList.remove('hidden');
  m.querySelector('#luDetailApply').addEventListener('click', () => {
    m.querySelector('[data-close]').click();
    if (x.pub) placeLineup(lu); else applyLineup(lu);
  });
}

// 把视频 URL 转成 iframe 嵌入(YouTube / B 站),其它返回链接
function renderVideoEmbed(url) {
  if (!url) return '';
  const frame = (src, site) => `<div class="video-box"><span>正在连 ${site}。一直没画面，多半是网络连不上它</span><iframe src="${src}" title="视频" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
  let m = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([\w-]+)/);
  if (m) {
    const at = url.match(/[?&]t=(\d+)/);
    return frame(`https://www.youtube.com/embed/${m[1]}${at ? '?start=' + at[1] : ''}`, 'YouTube');
  }
  // Bilibili (BV id)
  m = url.match(/bilibili\.com\/video\/(BV[\w]+)/i) || url.match(/^(BV[\w]+)$/);
  if (m) return frame(`https://player.bilibili.com/player.html?bvid=${m[1]}&autoplay=0`, 'B 站');
  // 直链 .mp4
  if (/\.(mp4|webm)$/i.test(url)) return `<video class="video-box" src="${escapeHTML(url)}" controls></video>`;
  // 其它 → 显示原链接
  return `<p class="note">视频链接：<a href="${escapeHTML(url)}" target="_blank" rel="noopener">${escapeHTML(url)}</a></p>`;
}

function ensureLineupExtraFilters() {
  const host = document.getElementById('lineupRoleFilter');
  if (!host) return;
  let extra = document.getElementById('lineupFilterExtra');
  if (extra) return;  // 已存在,不重复插
  extra = document.createElement('div');
  extra.id = 'lineupFilterExtra';
  extra.className = 'lineup-filter-extra';
  const sel = (id, label, opts) => `<select id="${id}" aria-label="${label}">${opts.map(([v, k]) => `<option value="${v}" ${I18N['zh-CN'][k] ? `data-i18n="${k}"` : ''}>${t(k)}</option>`).join('')}</select>`;
  extra.innerHTML = sel('lineupTypeFilter', '按类型筛', [['all', 'fKind'], ...Object.keys(LU_TYPE_LABEL_ZH).map(k => [k, 'lk_' + k])])
    + sel('lineupSiteFilter', '按点位筛', [['all', 'fSite'], ['A', 'A'], ['B', 'B'], ['C', 'C'], ['Mid', 'Mid']])
    + sel('lineupSideFilter', '按攻防筛', [['all', 'fSide'], ['进攻', 'atk'], ['防守', 'def']]);
  host.parentNode.insertBefore(extra, host.nextSibling);
  extra.querySelector('#lineupTypeFilter').addEventListener('change', e => {
    _lineupTypeFilter = e.target.value;
    refreshLineupList();
  });
  extra.querySelector('#lineupSiteFilter').addEventListener('change', e => {
    _lineupSiteFilter = e.target.value;
    refreshLineupList();
  });
  extra.querySelector('#lineupSideFilter').addEventListener('change', e => {
    _lineupSideFilter = e.target.value;
    refreshLineupList();
  });
  extra.addEventListener('change', e => e.target.classList.toggle('set', e.target.value !== 'all'));
}

function applyLineup(lineup) {
  if (!lineup) return;
  if (!lineup.objects || !lineup.objects.length) { selectLineup(lineup); return; }   // 公共库的:先在图上亮出来,要不要放由人决定
  // 按 canvas 尺寸变化等比 rescale 对象位置
  const ratio = lineup.canvasW ? canvas.getWidth() / lineup.canvasW : 1;
  const cloned = lineup.objects.map(o => {
    const copy = JSON.parse(JSON.stringify(o));
    copy.left = (copy.left || 0) * ratio;
    copy.top = (copy.top || 0) * ratio;
    // line 类型还要 rescale 端点
    if (copy.type === 'line') {
      copy.x1 = (copy.x1 || 0) * ratio;
      copy.y1 = (copy.y1 || 0) * ratio;
      copy.x2 = (copy.x2 || 0) * ratio;
      copy.y2 = (copy.y2 || 0) * ratio;
    }
    if (copy.data) copy.data = { ...copy.data, uid: newUid() };
    return copy;
  });
  fabric.util.enlivenObjects(cloned, list => {
    list.forEach(o => canvas.add(o));
    canvas.requestRenderAll();
    showToast(`放好了：「${lineup.name}」`);
    // 演示模式:闪烁高亮站位 + 落点(让用户立刻看清核心点位)
    if (lineup.standPos && lineup.landPos) {
      flashLineupKeyPoints(
        { x: lineup.standPos.x * ratio, y: lineup.standPos.y * ratio },
        { x: lineup.landPos.x * ratio, y: lineup.landPos.y * ratio },
      );
    }
  });
}

function flashLineupKeyPoints(stand, land) {
  // 在站位 / 落点位置短暂闪烁两个高亮圆圈
  const mkPulse = (pos, color) => {
    const ring = new fabric.Circle({
      left: pos.x, top: pos.y, radius: 25,
      originX: 'center', originY: 'center',
      fill: '', stroke: color, strokeWidth: 4,
      opacity: 0.9,
      selectable: false, evented: false,
      excludeFromExport: true,
      data: { type: 'callout' },  // 用 callout type 避免污染 snapshot
    });
    canvas.add(ring);
    canvas.bringToFront(ring);
    // 扩散 + 渐隐
    fabric.util.animate({
      startValue: 25, endValue: 60, duration: 900,
      onChange: v => { ring.set('radius', v); canvas.requestRenderAll(); },
    });
    fabric.util.animate({
      startValue: 0.9, endValue: 0, duration: 900,
      onChange: v => { ring.set('opacity', v); canvas.requestRenderAll(); },
      onComplete: () => canvas.remove(ring),
    });
  };
  // 站位(红色)→ 600ms 后落点(蓝色),逐步演示
  mkPulse(stand, '#ef4444');
  setTimeout(() => mkPulse(land, '#3b82f6'), 600);
}

// ================= TEMPLATES(预设战术模板)=================
// 简化版:每个模板 = (地图 + 5 个 agent 站位 + 可选辅助说明)
// 位置用 (0..1) 归一化坐标,应用时按当前 canvas 尺寸还原
const TEMPLATES = [
  {
    name: 'Ascent · A 攻',
    map: 'Ascent',
    verified: true,
    description: '经典 A 大三烟开门套路，Jett 跳点 + Sova 锁定 + 三烟分割 CT 视野',
    agents: [
      { name: 'Jett',      x: 0.55, y: 0.30 },
      { name: 'Sova',      x: 0.45, y: 0.35 },
      { name: 'Brimstone', x: 0.40, y: 0.45 },
      { name: 'Killjoy',   x: 0.50, y: 0.50 },
      { name: 'Sage',      x: 0.45, y: 0.55 },
    ],
    smokes: [
      { agent: 'Omen',      slot: 'Ability2', x: 0.62, y: 0.28 },  // A 主烟
      { agent: 'Brimstone', slot: 'Ability2', x: 0.55, y: 0.20 },  // Stairs 烟阵
    ],
  },
  {
    name: 'Bind · A 攻',
    map: 'Bind',
    verified: true,
    description: 'A 短双门齐推，Viper 毒墙分割 + Cypher 蛛丝防 retake',
    agents: [
      { name: 'Raze',      x: 0.30, y: 0.40 },
      { name: 'Sova',      x: 0.35, y: 0.55 },
      { name: 'Viper',     x: 0.40, y: 0.65 },
      { name: 'Cypher',    x: 0.45, y: 0.75 },
      { name: 'Omen',      x: 0.40, y: 0.50 },
    ],
    smokes: [
      { agent: 'Viper', slot: 'Ability1', x: 0.50, y: 0.30 },  // 毒墙
      { agent: 'Omen',  slot: 'Ability2', x: 0.55, y: 0.40 },  // 包点烟
    ],
  },
  {
    name: 'Haven · A 攻',
    verified: true,
    description: 'A 长 + A 短双线进攻，Skye 闪光开门 + Sage 墙堵 C 长',
    map: 'Haven',
    agents: [
      { name: 'Jett',      x: 0.40, y: 0.30 },
      { name: 'Sova',      x: 0.45, y: 0.35 },
      { name: 'Omen',      x: 0.50, y: 0.45 },
      { name: 'Killjoy',   x: 0.50, y: 0.55 },
      { name: 'Phoenix',   x: 0.35, y: 0.30 },
    ],
    smokes: [
      { agent: 'Omen', slot: 'Ability2', x: 0.30, y: 0.20 },  // A 长烟
      { agent: 'Sage', slot: 'Ability2', x: 0.42, y: 0.25 },  // Barrier
    ],
  },
  {
    name: 'Split · 中路控制',
    verified: true,
    description: '中路是 Split 命脉，Sage 墙断 mid + Omen 烟控水房，逼 CT 转防',
    map: 'Split',
    agents: [
      { name: 'Raze',      x: 0.50, y: 0.45 },
      { name: 'Breach',    x: 0.50, y: 0.55 },
      { name: 'Viper',     x: 0.55, y: 0.60 },
      { name: 'Cypher',    x: 0.45, y: 0.65 },
      { name: 'Sage',      x: 0.50, y: 0.50 },
    ],
    smokes: [
      { agent: 'Viper', slot: 'Ability1', x: 0.55, y: 0.30 },  // 中路毒墙
      { agent: 'Sage',  slot: 'Ability2', x: 0.48, y: 0.40 },
    ],
  },
  {
    name: 'Lotus · 三点选择',
    verified: true,
    description: 'Lotus 特殊三点图，前期信息位探 B 长 / C 大判断 CT 站位再决定主攻',
    map: 'Lotus',
    agents: [
      { name: 'Jett',      x: 0.50, y: 0.30 },
      { name: 'Fade',      x: 0.45, y: 0.40 },
      { name: 'Astra',     x: 0.50, y: 0.45 },
      { name: 'Killjoy',   x: 0.55, y: 0.55 },
      { name: 'Skye',      x: 0.45, y: 0.50 },
    ],
    smokes: [
      { agent: 'Astra',   slot: 'Ability1', x: 0.55, y: 0.30 },
      { agent: 'Killjoy', slot: 'Ultimate', x: 0.50, y: 0.65 },
    ],
  },
  {
    name: 'Icebox · B 包点',
    verified: true,
    description: 'B 大走管子，Viper 大招毒云 + Sova 锁定箭清架点',
    map: 'Icebox',
    agents: [
      { name: 'Jett',      x: 0.55, y: 0.30 },
      { name: 'Sova',      x: 0.45, y: 0.40 },
      { name: 'Viper',     x: 0.50, y: 0.50 },
      { name: 'Sage',      x: 0.50, y: 0.60 },
      { name: 'Killjoy',   x: 0.60, y: 0.55 },
    ],
    smokes: [
      { agent: 'Viper', slot: 'Ability1', x: 0.55, y: 0.35 },
      { agent: 'Sage',  slot: 'Ability2', x: 0.48, y: 0.45 },
    ],
  },
  {
    name: 'Breeze · A 攻',
    verified: true,
    description: 'A 大长道远程对枪，Viper 毒墙 + Cypher 蛛丝守 retake',
    map: 'Breeze',
    agents: [
      { name: 'Jett',      x: 0.30, y: 0.40 },
      { name: 'Sova',      x: 0.35, y: 0.50 },
      { name: 'Viper',     x: 0.40, y: 0.55 },
      { name: 'Cypher',    x: 0.45, y: 0.65 },
      { name: 'Astra',     x: 0.40, y: 0.45 },
    ],
    smokes: [
      { agent: 'Viper', slot: 'Ability1', x: 0.30, y: 0.35 },
      { agent: 'Astra', slot: 'Ability1', x: 0.25, y: 0.30 },
    ],
  },
  {
    name: 'Pearl · 中路压制',
    verified: true,
    description: 'Pearl 中路决定一切，Sova 锁定 + 双烟分割 mid，赢中后选打 A 或 B',
    map: 'Pearl',
    agents: [
      { name: 'Neon',      x: 0.50, y: 0.45 },
      { name: 'Fade',      x: 0.50, y: 0.55 },
      { name: 'Omen',      x: 0.55, y: 0.55 },
      { name: 'Chamber',   x: 0.45, y: 0.65 },
      { name: 'Sage',      x: 0.50, y: 0.50 },
    ],
    smokes: [
      { agent: 'Omen', slot: 'Ability2', x: 0.55, y: 0.30 },
      { agent: 'Sage', slot: 'Ability2', x: 0.48, y: 0.40 },
    ],
  },
  {
    name: 'Fracture · 双向进攻',
    verified: true,
    description: 'Fracture 攻方在两侧出生，A 攻同时双侧夹击，Breach 震慑弹清死角',
    map: 'Fracture',
    agents: [
      { name: 'Raze',      x: 0.30, y: 0.50 },
      { name: 'Breach',    x: 0.30, y: 0.40 },
      { name: 'Brimstone', x: 0.70, y: 0.50 },
      { name: 'Killjoy',   x: 0.50, y: 0.50 },
      { name: 'Sova',      x: 0.70, y: 0.40 },
    ],
    smokes: [
      { agent: 'Brimstone', slot: 'Ability2', x: 0.55, y: 0.30 },
      { agent: 'Killjoy',   slot: 'Ultimate', x: 0.50, y: 0.40 },
    ],
  },
  {
    name: 'Sunset · A 突破',
    verified: true,
    description: 'Sunset A 突破，Killjoy 炮塔守 spawn + Omen 烟封 A 长',
    map: 'Sunset',
    agents: [
      { name: 'Jett',      x: 0.30, y: 0.30 },
      { name: 'Skye',      x: 0.35, y: 0.40 },
      { name: 'Omen',      x: 0.40, y: 0.50 },
      { name: 'Cypher',    x: 0.45, y: 0.60 },
      { name: 'Sage',      x: 0.40, y: 0.45 },
    ],
    smokes: [
      { agent: 'Omen', slot: 'Ability2', x: 0.55, y: 0.30 },
      { agent: 'Sage', slot: 'Ability2', x: 0.50, y: 0.40 },
    ],
  },
  // ---- v55 新增 10 个进阶/防守/残局模板 ----
  {
    name: 'Ascent · B 防守',
    map: 'Ascent',
    agents: [
      { name: 'Killjoy',   x: 0.45, y: 0.70 },
      { name: 'Cypher',    x: 0.55, y: 0.78 },
      { name: 'Sova',      x: 0.40, y: 0.62 },
      { name: 'Viper',     x: 0.50, y: 0.65 },
      { name: 'Jett',      x: 0.45, y: 0.55 },
    ],
    smokes: [
      { agent: 'Viper', slot: 'Ability1', x: 0.42, y: 0.58 },
      { agent: 'Omen',  slot: 'Ability2', x: 0.50, y: 0.62 },
    ],
  },
  {
    name: 'Bind · B 短',
    map: 'Bind',
    agents: [
      { name: 'Raze',      x: 0.65, y: 0.55 },
      { name: 'Skye',      x: 0.70, y: 0.60 },
      { name: 'Brimstone', x: 0.72, y: 0.65 },
      { name: 'Killjoy',   x: 0.75, y: 0.70 },
      { name: 'Phoenix',   x: 0.68, y: 0.58 },
    ],
    smokes: [
      { agent: 'Brimstone', slot: 'Ability3', x: 0.62, y: 0.50 },
      { agent: 'Omen',      slot: 'Ability2', x: 0.55, y: 0.55 },
    ],
  },
  {
    name: 'Haven · C 长',
    map: 'Haven',
    agents: [
      { name: 'Jett',      x: 0.18, y: 0.42 },
      { name: 'Sova',      x: 0.22, y: 0.50 },
      { name: 'Omen',      x: 0.25, y: 0.55 },
      { name: 'Killjoy',   x: 0.30, y: 0.60 },
      { name: 'Skye',      x: 0.20, y: 0.45 },
    ],
    smokes: [
      { agent: 'Omen', slot: 'Ability2', x: 0.30, y: 0.40 },
      { agent: 'Omen', slot: 'Ability2', x: 0.25, y: 0.35 },
    ],
  },
  {
    name: 'Split · B 攻',
    map: 'Split',
    agents: [
      { name: 'Raze',      x: 0.60, y: 0.20 },
      { name: 'Skye',      x: 0.55, y: 0.25 },
      { name: 'Omen',      x: 0.50, y: 0.30 },
      { name: 'Sage',      x: 0.52, y: 0.35 },
      { name: 'Cypher',    x: 0.48, y: 0.40 },
    ],
    smokes: [
      { agent: 'Omen', slot: 'Ability2', x: 0.65, y: 0.30 },
      { agent: 'Viper', slot: 'Ability1', x: 0.58, y: 0.25 },
    ],
  },
  {
    name: 'Icebox · A 攻',
    map: 'Icebox',
    agents: [
      { name: 'Sova',      x: 0.35, y: 0.20 },
      { name: 'Viper',     x: 0.30, y: 0.25 },
      { name: 'Jett',      x: 0.40, y: 0.18 },
      { name: 'Killjoy',   x: 0.45, y: 0.30 },
      { name: 'Skye',      x: 0.32, y: 0.22 },
    ],
    smokes: [
      { agent: 'Viper', slot: 'Ability1', x: 0.50, y: 0.20 },
      { agent: 'Omen',  slot: 'Ability2', x: 0.45, y: 0.15 },
    ],
  },
  {
    name: 'Lotus · A 攻',
    map: 'Lotus',
    agents: [
      { name: 'Jett',      x: 0.30, y: 0.25 },
      { name: 'Fade',      x: 0.28, y: 0.30 },
      { name: 'Omen',      x: 0.32, y: 0.35 },
      { name: 'Killjoy',   x: 0.36, y: 0.40 },
      { name: 'Raze',      x: 0.34, y: 0.28 },
    ],
    smokes: [
      { agent: 'Omen', slot: 'Ability2', x: 0.40, y: 0.25 },
      { agent: 'Omen', slot: 'Ability2', x: 0.35, y: 0.20 },
    ],
  },
  {
    name: 'Breeze · B 攻',
    map: 'Breeze',
    agents: [
      { name: 'Jett',      x: 0.75, y: 0.55 },
      { name: 'Viper',     x: 0.70, y: 0.60 },
      { name: 'Sova',      x: 0.72, y: 0.65 },
      { name: 'Cypher',    x: 0.78, y: 0.70 },
      { name: 'KAY/O',     x: 0.68, y: 0.58 },
    ],
    smokes: [
      { agent: 'Viper', slot: 'Ability1', x: 0.65, y: 0.55 },
      { agent: 'Viper', slot: 'Ultimate', x: 0.62, y: 0.60 },
    ],
  },
  {
    name: 'Pearl · 中路争夺',
    map: 'Pearl',
    agents: [
      { name: 'Jett',      x: 0.50, y: 0.50 },
      { name: 'Sova',      x: 0.48, y: 0.55 },
      { name: 'Omen',      x: 0.52, y: 0.52 },
      { name: 'Killjoy',   x: 0.55, y: 0.58 },
      { name: 'Skye',      x: 0.46, y: 0.48 },
    ],
    smokes: [
      { agent: 'Omen', slot: 'Ability2', x: 0.58, y: 0.45 },
      { agent: 'Omen', slot: 'Ability2', x: 0.42, y: 0.55 },
    ],
  },
  {
    name: 'Sunset · B 防守',
    map: 'Sunset',
    agents: [
      { name: 'Killjoy',   x: 0.55, y: 0.72 },
      { name: 'Cypher',    x: 0.62, y: 0.78 },
      { name: 'Sova',      x: 0.50, y: 0.68 },
      { name: 'Omen',      x: 0.58, y: 0.70 },
      { name: 'Phoenix',   x: 0.52, y: 0.65 },
    ],
    smokes: [
      { agent: 'Omen', slot: 'Ability2', x: 0.50, y: 0.62 },
      { agent: 'Omen', slot: 'Ability2', x: 0.60, y: 0.65 },
    ],
  },
  {
    name: 'Fracture · 双开 A',
    map: 'Fracture',
    agents: [
      { name: 'Raze',      x: 0.25, y: 0.30 },
      { name: 'Breach',    x: 0.30, y: 0.35 },
      { name: 'Omen',      x: 0.40, y: 0.40 },
      { name: 'Killjoy',   x: 0.35, y: 0.45 },
      { name: 'Neon',      x: 0.28, y: 0.32 },
    ],
    smokes: [
      { agent: 'Omen', slot: 'Ability2', x: 0.45, y: 0.30 },
      { agent: 'Omen', slot: 'Ability2', x: 0.50, y: 0.35 },
    ],
  },
];

// ================= CLOUD SYNC(GitHub Gist)=================
const GIST_TOKEN_KEY = 'valoplant-gist-token';
const GIST_ID_KEY = 'valoplant-gist-id';

function setupCloudSync() {
  const btn = document.getElementById('cloudSyncBtn');
  if (!btn) return;
  btn.addEventListener('click', openCloudSyncDialog);
}

function openCloudSyncDialog() {
  const token = localStorage.getItem(GIST_TOKEN_KEY) || '', gistId = localStorage.getItem(GIST_ID_KEY) || '';
  const d = openSheet({
    title: '云同步', cls: 'sheet-ask', lead: '战术和 Lineup 库存进你自己的 GitHub Gist（私密），换台电脑接着用。',
    body: `
      <div class="ask-row"><label for="gistToken">GitHub Token</label>
        <div class="field-row"><input class="field" id="gistToken" type="password" autocomplete="off" placeholder="${token ? `已存：${escapeHTML(token.slice(0, 4))}…${escapeHTML(token.slice(-4))}` : '粘贴 Personal Access Token'}"><button class="btn" type="button" data-op="token">存下</button></div>
        <p class="note">在 <a href="https://github.com/settings/tokens" target="_blank" rel="noopener">github.com/settings/tokens</a> 生成，只需要 gist 权限。只存在这个浏览器里。</p></div>
      <div class="op-list">
        <button type="button" data-op="up" ${token ? '' : 'disabled'}>${ic('upload')}<span><b>上传</b><small>${gistId ? `更新 Gist ${escapeHTML(gistId.slice(0, 10))}…` : '建一个新的私密 Gist'}</small></span></button>
        <button type="button" data-op="down" ${token && gistId ? '' : 'disabled'}>${ic('download')}<span><b>下载</b><small>用云端那份换掉本地的战术和 Lineup</small></span></button>
        <button type="button" data-op="clear" ${token || gistId ? '' : 'disabled'}>${ic('trash')}<span><b>忘掉 Token 和 Gist</b><small>只清本地记录，Gist 里的内容还在</small></span></button>
      </div>`,
  });
  d.addEventListener('click', async e => {
    const op = e.target.closest('[data-op]')?.dataset.op;
    if (!op) return;
    if (op === 'token') {
      const v = d.querySelector('#gistToken').value.trim();
      if (!v) { d.querySelector('#gistToken').focus(); return; }
      localStorage.setItem(GIST_TOKEN_KEY, v);
      d.close(); openCloudSyncDialog(); showToast('Token 已保存（只存本地）');
    } else if (op === 'up') { d.close(); cloudSyncUpload(); }
    else if (op === 'down') { d.close(); cloudSyncDownload(); }
    else if (op === 'clear') {
      localStorage.removeItem(GIST_TOKEN_KEY); localStorage.removeItem(GIST_ID_KEY);
      d.close(); showToast('Token 和 Gist ID 已清除', { action: '撤销', run: () => { if (token) localStorage.setItem(GIST_TOKEN_KEY, token); if (gistId) localStorage.setItem(GIST_ID_KEY, gistId); } });
    }
  });
}

async function cloudSyncUpload() {
  const token = localStorage.getItem(GIST_TOKEN_KEY);
  if (!token) { showToast('请先设 Token'); return; }
  const payload = {
    tactic: localStorage.getItem(STORAGE_KEY) || null,
    lineups: localStorage.getItem(LINEUPS_KEY) || null,
    lang: localStorage.getItem(LANG_KEY) || null,
    savedAt: new Date().toISOString(),
  };
  const body = {
    description: 'Valoplant 战术板云同步',
    public: false,
    files: { 'valoplant-data.json': { content: JSON.stringify(payload, null, 2) } },
  };
  const gistId = localStorage.getItem(GIST_ID_KEY);
  const method = gistId ? 'PATCH' : 'POST';
  const url = gistId
    ? `https://api.github.com/gists/${gistId}`
    : `https://api.github.com/gists`;
  try {
    showToast('正在上传…');
    const res = await fetch(url, {
      method,
      headers: { Authorization: `token ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.id) localStorage.setItem(GIST_ID_KEY, data.id);
    showToast(`已${gistId ? '更新' : '上传'} Gist:${data.id || gistId}`);
  } catch (e) {
    showToast('上传失败：' + e.message);
  }
}

async function cloudSyncDownload() {
  const token = localStorage.getItem(GIST_TOKEN_KEY);
  const gistId = localStorage.getItem(GIST_ID_KEY);
  if (!token || !gistId) { showToast('请先设 Token 并上传一次'); return; }
  if (!await askConfirm('用云端那份换掉本地的？', { detail: '现在的战术和 Lineup 库会被覆盖。', ok: '下载并覆盖', danger: true })) return;
  try {
    showToast('正在下载…');
    const res = await fetch(`https://api.github.com/gists/${gistId}`, {
      headers: { Authorization: `token ${token}` },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const file = data.files && data.files['valoplant-data.json'];
    if (!file) throw new Error('Gist 内没有 valoplant-data.json');
    const payload = JSON.parse(file.content);
    if (payload.tactic) localStorage.setItem(STORAGE_KEY, payload.tactic);
    if (payload.lineups) localStorage.setItem(LINEUPS_KEY, payload.lineups);
    if (payload.lang) localStorage.setItem(LANG_KEY, payload.lang);
    showToast('下载成功，刷新页面应用');
    setTimeout(() => location.reload(), 800);
  } catch (e) {
    showToast('下载失败：' + e.message);
  }
}

// ================= COMMUNITY PLAZA(社区 Gist 分享广场) =================
// 任何人把 Lineup 导出成 public Gist 后,把 Gist URL 分享出来,别人就可以一键导入。
// 这里只做客户端:输入 Gist URL → 抓取 → 合并到本地 lineup 库。
function setupCommunity() {
  const btn = document.getElementById('communityBtn');
  if (!btn) return;
  btn.addEventListener('click', openCommunityDialog);
}

// 内置的几个种子 Gist URL,user 想分享只要 PR 改这个数组,或者用 prompt 自己粘
const COMMUNITY_SEEDS = [
  // 格式:{ url: 'https://gist.github.com/<user>/<id>', desc: '简介' }
  // 占位:用户可以自己粘 URL,后续社区贡献可以扩充这个数组
];

function openCommunityDialog() {
  const mine = Object.values(loadAllLineups()).reduce((s, arr) => s + (Array.isArray(arr) ? arr.length : 0), 0);
  const d = openSheet({
    title: '战术广场', cls: 'sheet-ask', lead: '别人把 Lineup 库发成公开 Gist，你贴上地址就能并进自己的库。',
    body: `
      <div class="ask-row"><label for="gistUrl">导入一份</label>
        <div class="field-row"><input class="field" id="gistUrl" type="url" placeholder="https://gist.github.com/…" autocomplete="off"><button class="btn btn-main" type="button" data-op="import">导入</button></div></div>
      ${COMMUNITY_SEEDS.length ? `<div class="op-list">${COMMUNITY_SEEDS.map((s, i) => `<button type="button" data-seed="${i}">${ic('download')}<span><b>${escapeHTML(s.desc)}</b><small>${escapeHTML(s.url)}</small></span></button>`).join('')}</div>` : ''}
      <div class="op-list"><button type="button" data-op="publish">${ic('globe')}<span><b>把我的发出去</b><small>${mine ? `${mine} 条 Lineup，建成公开 Gist（要先在云同步里存 Token）` : '你还没有自己存的 Lineup'}</small></span></button></div>`,
  });
  d.addEventListener('click', e => {
    const op = e.target.closest('[data-op]')?.dataset.op, seed = e.target.closest('[data-seed]')?.dataset.seed;
    if (seed != null) { d.close(); importFromGistURL(COMMUNITY_SEEDS[+seed].url); }
    else if (op === 'import') { const v = d.querySelector('#gistUrl').value.trim(); if (!v) { d.querySelector('#gistUrl').focus(); return; } d.close(); importFromGistURL(v); }
    else if (op === 'publish') { d.close(); exportLineupsAsPublicGist(); }
  });
}

function parseGistId(url) {
  if (!url) return null;
  // 兼容 gist.github.com/<user>/<id>  /  gist.github.com/<id>  /  纯 id
  const m = url.match(/gist\.github\.com\/(?:[^/]+\/)?([a-f0-9]{8,})/i) || url.match(/^([a-f0-9]{8,})$/i);
  return m ? m[1] : null;
}

async function importFromGistURL(url) {
  const id = parseGistId(url);
  if (!id) { showToast('无法解析 Gist ID'); return; }
  try {
    showToast('正在拉取…');
    const res = await fetch(`https://api.github.com/gists/${id}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    // 优先找 valoplant-lineups.json,其次 valoplant-data.json
    const files = data.files || {};
    let raw = null;
    if (files['valoplant-lineups.json']) {
      raw = files['valoplant-lineups.json'].content;
    } else if (files['valoplant-data.json']) {
      // data.json 是云同步格式,里面有 lineups 字段(stringified)
      const wrap = JSON.parse(files['valoplant-data.json'].content);
      raw = wrap.lineups || null;
    } else {
      // 兜底:扫描所有 .json 文件
      for (const k of Object.keys(files)) {
        if (k.endsWith('.json')) { raw = files[k].content; break; }
      }
    }
    if (!raw) throw new Error('Gist 内未找到 lineup JSON');
    const incoming = typeof raw === 'string' ? JSON.parse(raw) : raw;
    // incoming 形如 { mapId: [lineup,...] }
    const local = loadAllLineups();
    let added = 0;
    for (const mapId of Object.keys(incoming || {})) {
      if (!Array.isArray(incoming[mapId])) continue;
      if (!local[mapId]) local[mapId] = [];
      for (const l of incoming[mapId]) {
        // 重新生成 id 避免冲突,并打上「来自社区」标记
        const copy = { ...l, id: 'lu_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8), fromCommunity: true };
        local[mapId].push(copy);
        added++;
      }
    }
    saveAllLineups(local);
    refreshLineupList && refreshLineupList();
    showToast(`已导入 ${added} 条 Lineup`);
  } catch (e) {
    showToast('导入失败：' + e.message);
  }
}

async function exportLineupsAsPublicGist() {
  const token = localStorage.getItem(GIST_TOKEN_KEY);
  if (!token) { showToast('请先在「云同步」里设置 Token'); return; }
  const all = loadAllLineups();
  const count = Object.values(all).reduce((s, arr) => s + (Array.isArray(arr) ? arr.length : 0), 0);
  if (count === 0) { showToast('本地还没有 Lineup，无法分享'); return; }
  const r = await askForm({ title: `公开分享 ${count} 条 Lineup`, lead: '会在你的 GitHub 账号下建一个公开 Gist，任何人都能看到。', fields: [{ name: 'desc', label: '简介', value: 'Valoplant 战术板 Lineup 分享' }], ok: '建成公开 Gist' });
  if (!r) return;
  const desc = r.desc.trim();
  try {
    showToast('正在创建公开 Gist…');
    const body = {
      description: desc || 'Valoplant Lineup',
      public: true,
      files: { 'valoplant-lineups.json': { content: JSON.stringify(all, null, 2) } },
    };
    const res = await fetch('https://api.github.com/gists', {
      method: 'POST',
      headers: { Authorization: `token ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const url = data.html_url;
    await copyText(url, '公开 Gist 建好了，地址已复制');
  } catch (e) {
    showToast('创建失败：' + e.message);
  }
}

// ================= CROSSHAIR DATABASE(strats.gg 招牌功能) =================
// Valorant 准星 code 格式:`0;P;c;5;u;0.001;h;0;m;1;0l;4;0a;1;0f;0;1b;0`
// 解析:semicolon 分隔的 key;value 对,数字 key 前缀(0/1)表示 inner/outer 线
//   c  = color (0..7 = white/green/yellow-green/green-yellow/yellow/cyan/pink/red, 8+ = custom hex)
//   u  = custom color hex (RRGGBBAA)
//   h  = 是否使用 outline (0/1)
//   m  = 移动时显示 (0/1)
//   d  = 中心点 dot (0/1)
//   z  = dot size
//   a  = dot opacity
//   o  = outline opacity
//   t  = outline thickness
//   0l/1l = inner/outer line length
//   0t/1t = inner/outer line thickness
//   0o/1o = inner/outer center gap(离中心多远)
//   0a/1a = inner/outer line opacity
//   0g/1g = 竖线长度单独设(0/1 开关)
//   0f/1f = inner/outer firing error multiplier
//   0b/1b = enable outer lines
//   0v/1v = vertical line length (when separated)
// 我们做简化版,渲染主要的 inner/outer cross + center dot + outline。
const CROSSHAIRS_KEY = 'valoplant-crosshairs-v1';

const CH_COLORS = [
  '#FFFFFF', // 0 white
  '#00FF00', // 1 green
  '#7FFF00', // 2 yellow-green
  '#DFFF00', // 3 green-yellow
  '#FFFF00', // 4 yellow
  '#00FFFF', // 5 cyan
  '#FF00FF', // 6 pink
  '#FF0000', // 7 red
];

// 10 个 pro 选手准星 code(常见公开 code,2024-2025 期版本)
const CH_PRESETS = [
  { name: 'TenZ',     code: '0;s;1;P;c;1;h;0;0l;4;0o;1;0a;1;0f;0;1b;0' },
  { name: 'Asuna',    code: '0;P;c;5;h;0;0l;3;0o;1;0a;1;0f;0;1b;0' },
  { name: 'Demon1',   code: '0;P;c;7;u;FFFFFFFF;h;0;d;1;z;3;0b;0;1b;0' },
  { name: 'yay',      code: '0;P;c;1;o;1;f;0;0l;5;0o;1;0a;1;0f;0;1b;0' },
  { name: 'nAts',     code: '0;P;c;4;h;0;d;1;z;2;0l;0;0o;1;0a;1;0f;0;1b;0' },
  { name: 'ScreaM',   code: '0;P;c;7;h;0;d;1;z;3;0b;0;1b;0' },
  { name: 'Aspas',    code: '0;P;c;1;h;0;f;0;0l;3;0a;1;0f;0;1b;0' },
  { name: 'cNed',     code: '0;P;c;0;u;00FF00FF;h;0;0l;2;0t;2;0o;1;0a;1;0f;0;1b;0' },
  { name: 'Derke',    code: '0;P;c;5;h;0;0l;2;0t;3;0o;3;0a;1;0f;0;1b;0' },
  { name: 'f0rsakeN', code: '0;P;c;4;h;0;0l;4;0o;1;0a;1;0f;0;1b;0' },
];

function parseCrosshairCode(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  // 默认值(Valorant 默认准星)
  const cfg = {
    color: 0, customHex: null,
    hasOutline: true, outlineOpacity: 0.5, outlineThickness: 1,
    showDot: false, dotOpacity: 1, dotSize: 2,
    innerEnabled: true,
    innerLen: 6, innerThick: 2, innerGap: 3,
    innerOpacity: 0.8, innerVOffset: 0,
    outerEnabled: true,
    outerLen: 2, outerThick: 2, outerGap: 10,
    outerOpacity: 0.35,
  };
  // 只读主准星(P 段):后面的 A(开镜)、S(狙)两段用的是同样的键,一起读会把主准星盖掉
  const all = s.split(';').filter(x => x !== '');
  const from = all.indexOf('P');
  const parts = from < 0 ? [] : all.slice(from + 1);
  const to = parts.findIndex(x => x === 'A' || x === 'S');
  if (to >= 0) parts.length = to;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    const v = parts[i + 1];
    const n = parseFloat(v);
    switch (k) {
      case 'c': cfg.color = n | 0; break;
      case 'u': cfg.customHex = v; break;
      case 'h': cfg.hasOutline = n === 1; break;
      case 'o': cfg.outlineOpacity = n; break;
      case 't': cfg.outlineThickness = n; break;
      case 'd': cfg.showDot = n === 1; break;
      // z = 点大小,a = 点浓度。v214 以前这里的编辑器写反了:小于 1 的 z、大于 1 的 a 只会是那时存的,照旧意思读
      case 'z': if (n < 1) cfg.dotOpacity = n; else cfg.dotSize = n; break;
      case 'a': if (n > 1) cfg.dotSize = n; else cfg.dotOpacity = n; break;
      // inner (0 prefix)
      case '0b': cfg.innerEnabled = n === 1; break;
      case '0l': cfg.innerLen = n; break;
      case '0t': cfg.innerThick = n; break;
      // 0o / 1o = 离中心多远。0g / 1g 在游戏里是 0/1 的开关;比 1 大的是 v214 以前这里存的间距
      case '0o': cfg.innerGap = n; break;
      case '0g': if (n > 1) cfg.innerGap = n; break;
      case '0a': cfg.innerOpacity = n; break;
      case '0v': cfg.innerVOffset = n; break;
      // outer (1 prefix)
      case '1b': cfg.outerEnabled = n === 1; break;
      case '1l': cfg.outerLen = n; break;
      case '1t': cfg.outerThick = n; break;
      case '1o': cfg.outerGap = n; break;
      case '1g': if (n > 1) cfg.outerGap = n; break;
      case '1a': cfg.outerOpacity = n; break;
    }
  }
  return cfg;
}

function crosshairColor(cfg) {
  if (cfg.color >= 8 && cfg.customHex) {
    const h = cfg.customHex.replace('#', '');
    if (h.length === 8) return '#' + h.slice(0, 6);
    if (h.length === 6) return '#' + h;
  }
  return CH_COLORS[cfg.color] || '#FFFFFF';
}

function renderCrosshair(canvas, cfg) {
  if (!canvas || !cfg) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  // 背景画成一条走廊:墙、地面、尽头的门洞。准星要压在真实场景那种灰度上看,才知道颜色和粗细合不合适
  const g = ctx.createLinearGradient(0, 0, 0, H);
  [[0, '#565e69'], [0.52, '#7b8590'], [0.52, '#585e66'], [1, '#2d3136']].forEach(([p, c]) => g.addColorStop(p, c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  if (W >= 200) {
    const poly = (c, pts) => { ctx.fillStyle = c; ctx.beginPath(); pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x * W, y * H)); ctx.fill(); };
    poly('rgba(24,27,32,0.42)', [[0, 0], [0.30, 0.24], [0.30, 0.60], [0, 0.86]]);
    poly('rgba(255,255,255,0.07)', [[1, 0], [0.70, 0.24], [0.70, 0.60], [1, 0.86]]);
    poly('rgba(214,226,238,0.30)', [[0.40, 0.28], [0.60, 0.28], [0.60, 0.58], [0.40, 0.58]]);
    poly('rgba(24,27,32,0.50)', [[0.74, 0.52], [0.88, 0.50], [0.88, 0.72], [0.74, 0.68]]);
  }
  const cx = W / 2, cy = H / 2;
  const color = crosshairColor(cfg);
  const outlineEnabled = cfg.hasOutline;
  const outlineW = Math.max(1, cfg.outlineThickness || 1);

  function drawLine(x1, y1, x2, y2, thick, alpha) {
    if (outlineEnabled) {
      ctx.strokeStyle = `rgba(0,0,0,${cfg.outlineOpacity || 0.5})`;
      ctx.lineWidth = thick + outlineW * 2;
      ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
    ctx.strokeStyle = hexWithAlpha(color, alpha);
    ctx.lineWidth = thick;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }

  // INNER lines (4 段:上下左右)
  if (cfg.innerEnabled) {
    const len = cfg.innerLen * 2; // px scale
    const gap = cfg.innerGap * 2;
    const thick = Math.max(1, cfg.innerThick);
    const a = clamp01(cfg.innerOpacity);
    // 上
    drawLine(cx, cy - gap, cx, cy - gap - len, thick, a);
    // 下
    drawLine(cx, cy + gap, cx, cy + gap + len, thick, a);
    // 左
    drawLine(cx - gap, cy, cx - gap - len, cy, thick, a);
    // 右
    drawLine(cx + gap, cy, cx + gap + len, cy, thick, a);
  }
  // OUTER lines (默认 disabled,b=1 才开)
  if (cfg.outerEnabled) {
    const len = cfg.outerLen * 2;
    const gap = cfg.outerGap * 2;
    const thick = Math.max(1, cfg.outerThick);
    const a = clamp01(cfg.outerOpacity);
    drawLine(cx, cy - gap, cx, cy - gap - len, thick, a);
    drawLine(cx, cy + gap, cx, cy + gap + len, thick, a);
    drawLine(cx - gap, cy, cx - gap - len, cy, thick, a);
    drawLine(cx + gap, cy, cx + gap + len, cy, thick, a);
  }
  // CENTER DOT
  if (cfg.showDot) {
    const r = Math.max(1, cfg.dotSize);
    if (outlineEnabled) {
      ctx.fillStyle = `rgba(0,0,0,${cfg.outlineOpacity || 0.5})`;
      ctx.beginPath(); ctx.arc(cx, cy, r + outlineW, 0, Math.PI*2); ctx.fill();
    }
    ctx.fillStyle = hexWithAlpha(color, clamp01(cfg.dotOpacity));
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2); ctx.fill();
  }
}

// 反向:把 cfg 对象转成 Valorant 准星 code 字符串
function buildCrosshairCode(cfg) {
  if (!cfg) return '';
  const out = ['0', 'P'];
  // color
  out.push('c', String(cfg.color | 0));
  if (cfg.color >= 8 && cfg.customHex) out.push('u', cfg.customHex);
  // outline
  out.push('h', cfg.hasOutline ? '1' : '0');
  if (cfg.hasOutline) out.push('o', round2(cfg.outlineOpacity));
  // dot
  if (cfg.showDot) {
    out.push('d', '1');
    if (cfg.dotSize !== 2) out.push('z', String(cfg.dotSize | 0));
    if (cfg.dotOpacity !== 1) out.push('a', round2(cfg.dotOpacity));
  }
  // inner (0 prefix)
  if (!cfg.innerEnabled) out.push('0b', '0');
  if (cfg.innerLen !== 6) out.push('0l', String(cfg.innerLen | 0));
  if (cfg.innerThick !== 2) out.push('0t', String(cfg.innerThick | 0));
  if (cfg.innerGap !== 3) out.push('0o', String(cfg.innerGap | 0));
  if (cfg.innerOpacity !== 0.8) out.push('0a', round2(cfg.innerOpacity));
  // outer (1 prefix)
  out.push('1b', cfg.outerEnabled ? '1' : '0');
  if (cfg.outerEnabled) {
    if (cfg.outerLen !== 2) out.push('1l', String(cfg.outerLen | 0));
    if (cfg.outerThick !== 2) out.push('1t', String(cfg.outerThick | 0));
    if (cfg.outerGap !== 10) out.push('1o', String(cfg.outerGap | 0));
    if (cfg.outerOpacity !== 0.35) out.push('1a', round2(cfg.outerOpacity));
  }
  return out.join(';');
}
function round2(x) {
  const n = Math.round((+x || 0) * 100) / 100;
  // 整数不加小数点
  return (n === (n | 0)) ? String(n) : String(n);
}

function clamp01(x) { return Math.max(0, Math.min(1, isFinite(x) ? x : 1)); }
function hexWithAlpha(hex, a) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0,2), 16);
  const g = parseInt(h.slice(2,4), 16);
  const b = parseInt(h.slice(4,6), 16);
  return `rgba(${r},${g},${b},${clamp01(a)})`;
}

// ---- Crosshair storage ----
function loadCrosshairs() {
  try {
    const raw = localStorage.getItem(CROSSHAIRS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}
function saveCrosshairs(list) {
  try { localStorage.setItem(CROSSHAIRS_KEY, JSON.stringify(list)); }
  catch (e) { console.warn('crosshair save fail', e); }
}

// ---- Crosshair UI wiring ----
let _chCurrent = null; // 当前预览的 cfg + code
function setupCrosshair() {
  const btn = document.getElementById('crosshairBtn');
  if (!btn) return;
  btn.addEventListener('click', openCrosshairModal);
  const modal = document.getElementById('crosshairModal');
  if (!modal) return;
  // 关闭
  modal.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', () => modal.classList.add('hidden')));
  // 输入框实时预览
  const input = document.getElementById('chInput');
  input.addEventListener('input', () => {
    const code = input.value.trim();
    const cfg = parseCrosshairCode(code);
    if (cfg) {
      _chCurrent = { code, cfg };
      renderCrosshair(document.getElementById('chPreviewCanvas'), cfg);
      renderChParams(cfg);
      syncEditorFromCfg();
      document.getElementById('chPreviewLabel').textContent = t('ch_preview') || '预览';
    }
  });
  // 保存
  document.getElementById('chSaveBtn').addEventListener('click', saveCurrentCrosshair);
  // 复制 code
  document.getElementById('chCopyBtn').addEventListener('click', async () => {
    if (!_chCurrent) { showToast('请先粘 code'); return; }
    copyText(_chCurrent.code, '准星 code 已复制');
  });
  // 导出 PNG
  document.getElementById('chPngBtn').addEventListener('click', () => {
    const c = document.getElementById('chPreviewCanvas');
    const url = c.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url; a.download = `crosshair-${Date.now()}.png`;
    a.click();
  });
  // 分享(URL hash 编码)
  document.getElementById('chShareBtn').addEventListener('click', async () => {
    if (!_chCurrent) { showToast('请先粘 code'); return; }
    const u = new URL(location.href);
    u.hash = 'ch=' + encodeURIComponent(_chCurrent.code);
    copyText(u.toString(), '准星链接已复制');
  });
  // 🎯 画板预览(crosshair overlay)
  const boardBtn = document.getElementById('chBoardBtn');
  if (boardBtn) {
    boardBtn.addEventListener('click', toggleCrosshairOverlay);
  }
  // 调参面板
  setupCrosshairEditor();
}

// 切换画板上的准星 overlay 显隐 + 渲染
let _crosshairOverlayOn = false;
function toggleCrosshairOverlay() {
  if (!_chCurrent) { showToast('请先粘 code 或选 preset'); return; }
  _crosshairOverlayOn = !_crosshairOverlayOn;
  const o = document.getElementById('crosshairOverlay');
  if (!o) return;
  o.classList.toggle('hidden', !_crosshairOverlayOn);
  if (_crosshairOverlayOn) {
    // overlay 大小固定 200x200
    o.width = 200; o.height = 200;
    renderCrosshair(o, _chCurrent.cfg);
    // 把背景擦掉(原 renderCrosshair 画了渐变 + 网格,画板上不需要)
    redrawCrosshairOverlayClean();
    showToast('准星放在画板正中了', { action: '收起', run: toggleCrosshairOverlay });
    // 关 modal 后 overlay 仍可见
    document.getElementById('crosshairModal').classList.add('hidden');
  }
}
// 重画 overlay,只画十字 + 中心点,不要背景
function redrawCrosshairOverlayClean() {
  const o = document.getElementById('crosshairOverlay');
  if (!o || !_chCurrent) return;
  const ctx = o.getContext('2d');
  ctx.clearRect(0, 0, o.width, o.height);
  const cfg = _chCurrent.cfg;
  const cx = o.width / 2, cy = o.height / 2;
  const color = crosshairColor(cfg);
  const outlineEnabled = cfg.hasOutline;
  const outlineW = Math.max(1, cfg.outlineThickness || 1);
  function drawLine(x1, y1, x2, y2, thick, alpha) {
    if (outlineEnabled) {
      ctx.strokeStyle = `rgba(0,0,0,${cfg.outlineOpacity || 0.5})`;
      ctx.lineWidth = thick + outlineW * 2;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
    ctx.strokeStyle = hexWithAlpha(color, alpha);
    ctx.lineWidth = thick;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  if (cfg.innerEnabled) {
    const len = cfg.innerLen * 2, gap = cfg.innerGap * 2, thick = Math.max(1, cfg.innerThick);
    const a = clamp01(cfg.innerOpacity);
    drawLine(cx, cy - gap, cx, cy - gap - len, thick, a);
    drawLine(cx, cy + gap, cx, cy + gap + len, thick, a);
    drawLine(cx - gap, cy, cx - gap - len, cy, thick, a);
    drawLine(cx + gap, cy, cx + gap + len, cy, thick, a);
  }
  if (cfg.outerEnabled) {
    const len = cfg.outerLen * 2, gap = cfg.outerGap * 2, thick = Math.max(1, cfg.outerThick);
    const a = clamp01(cfg.outerOpacity);
    drawLine(cx, cy - gap, cx, cy - gap - len, thick, a);
    drawLine(cx, cy + gap, cx, cy + gap + len, thick, a);
    drawLine(cx - gap, cy, cx - gap - len, cy, thick, a);
    drawLine(cx + gap, cy, cx + gap + len, cy, thick, a);
  }
  if (cfg.showDot) {
    const r = Math.max(1, cfg.dotSize);
    if (outlineEnabled) {
      ctx.fillStyle = `rgba(0,0,0,${cfg.outlineOpacity || 0.5})`;
      ctx.beginPath(); ctx.arc(cx, cy, r + outlineW, 0, Math.PI*2); ctx.fill();
    }
    ctx.fillStyle = hexWithAlpha(color, clamp01(cfg.dotOpacity));
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2); ctx.fill();
  }
}

// 滑块面板:用户改任何一个滑块 → 反向生成 code → 更新输入框 + 重渲染
function setupCrosshairEditor() {
  // 8 个 color 色块
  const colorRow = document.getElementById('chColorRow');
  if (colorRow && !colorRow.dataset.built) {
    colorRow.dataset.built = '1';
    CH_COLORS.forEach((hex, i) => {
      const b = document.createElement('button');
      b.className = 'ch-color-swatch';
      b.style.background = hex;
      b.dataset.color = i;
      b.title = ['白','绿','黄绿','浅黄绿','黄','青','粉','红'][i] || '';
      b.addEventListener('click', () => onChEditorColor(i));
      colorRow.appendChild(b);
    });
    // 自定义颜色(原生 color picker)
    const cu = document.createElement('input');
    cu.type = 'color'; cu.className = 'ch-color-swatch ch-color-custom';
    cu.title = '自定义颜色';
    cu.value = '#ff00ff';
    cu.addEventListener('input', () => {
      const hex = cu.value.replace('#', '').toUpperCase() + 'FF';
      if (!_chCurrent) return;
      _chCurrent.cfg.color = 8;  // 8+ = custom
      _chCurrent.cfg.customHex = hex;
      onChEditorChange();
    });
    colorRow.appendChild(cu);
  }
  // 所有 toggle + slider 双向绑定
  const bindings = [
    ['chToggleOutline', 'checkbox', cfg => cfg.hasOutline, (cfg, v) => cfg.hasOutline = v, 'outline'],
    ['chSlOutAlpha',    'range',    cfg => cfg.outlineOpacity, (cfg, v) => cfg.outlineOpacity = v, 'chSlOutAlphaV'],
    ['chToggleDot',     'checkbox', cfg => cfg.showDot, (cfg, v) => cfg.showDot = v, 'dot'],
    ['chSlDotSize',     'range',    cfg => cfg.dotSize, (cfg, v) => cfg.dotSize = v|0, 'chSlDotSizeV'],
    ['chSlDotAlpha',    'range',    cfg => cfg.dotOpacity, (cfg, v) => cfg.dotOpacity = v, 'chSlDotAlphaV'],
    ['chToggleInner',   'checkbox', cfg => cfg.innerEnabled, (cfg, v) => cfg.innerEnabled = v, 'inner'],
    ['chSlInLen',       'range',    cfg => cfg.innerLen, (cfg, v) => cfg.innerLen = v|0, 'chSlInLenV'],
    ['chSlInThick',     'range',    cfg => cfg.innerThick, (cfg, v) => cfg.innerThick = v|0, 'chSlInThickV'],
    ['chSlInGap',       'range',    cfg => cfg.innerGap, (cfg, v) => cfg.innerGap = v|0, 'chSlInGapV'],
    ['chSlInAlpha',     'range',    cfg => cfg.innerOpacity, (cfg, v) => cfg.innerOpacity = v, 'chSlInAlphaV'],
    ['chToggleOuter',   'checkbox', cfg => cfg.outerEnabled, (cfg, v) => cfg.outerEnabled = v, 'outer'],
    ['chSlOutLen',      'range',    cfg => cfg.outerLen, (cfg, v) => cfg.outerLen = v|0, 'chSlOutLenV'],
    ['chSlOutThick',    'range',    cfg => cfg.outerThick, (cfg, v) => cfg.outerThick = v|0, 'chSlOutThickV'],
    ['chSlOutGap',      'range',    cfg => cfg.outerGap, (cfg, v) => cfg.outerGap = v|0, 'chSlOutGapV'],
    ['chSlOutAlpha2',   'range',    cfg => cfg.outerOpacity, (cfg, v) => cfg.outerOpacity = v, 'chSlOutAlpha2V'],
  ];
  bindings.forEach(([id, type, get, set, valSpanId]) => {
    const el = document.getElementById(id);
    if (!el || el.dataset.bound) return;
    el.dataset.bound = '1';
    const evt = type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(evt, () => {
      if (!_chCurrent) return;
      const v = type === 'checkbox' ? el.checked : parseFloat(el.value);
      set(_chCurrent.cfg, v);
      // group toggle:同步 disabled 视觉
      if (type === 'checkbox') {
        const group = document.querySelector(`.ch-edit-group[data-group="${valSpanId}"]`);
        if (group) group.classList.toggle('disabled', !v);
      } else if (valSpanId) {
        const span = document.getElementById(valSpanId);
        if (span) span.textContent = formatChVal(v);
      }
      onChEditorChange();
    });
  });
  // 重置默认
  const resetBtn = document.getElementById('chResetBtn');
  if (resetBtn && !resetBtn.dataset.bound) {
    resetBtn.dataset.bound = '1';
    resetBtn.addEventListener('click', () => {
      _chCurrent = { code: '0;P;c;5;h;0;0l;4;0a;1;1b;0', cfg: parseCrosshairCode('0;P;c;5;h;0;0l;4;0a;1;1b;0') };
      syncEditorFromCfg();
      document.getElementById('chInput').value = _chCurrent.code;
      renderCrosshair(document.getElementById('chPreviewCanvas'), _chCurrent.cfg);
      renderChParams(_chCurrent.cfg);
    });
  }
}

// 滑块改完 → 反向生成 code → 同步预览
function onChEditorChange() {
  if (!_chCurrent) return;
  _chCurrent.code = buildCrosshairCode(_chCurrent.cfg);
  document.getElementById('chInput').value = _chCurrent.code;
  renderCrosshair(document.getElementById('chPreviewCanvas'), _chCurrent.cfg);
  renderChParams(_chCurrent.cfg);
  if (_crosshairOverlayOn) redrawCrosshairOverlayClean();
}

// 切换 preset / 输入框时,把 cfg 状态同步到滑块
function syncEditorFromCfg() {
  if (!_chCurrent) return;
  const c = _chCurrent.cfg;
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = v; };
  const setSpan = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = formatChVal(v); };
  setChk('chToggleOutline', c.hasOutline);
  setVal('chSlOutAlpha', c.outlineOpacity); setSpan('chSlOutAlphaV', c.outlineOpacity);
  setChk('chToggleDot', c.showDot);
  setVal('chSlDotSize', c.dotSize); setSpan('chSlDotSizeV', c.dotSize);
  setVal('chSlDotAlpha', c.dotOpacity); setSpan('chSlDotAlphaV', c.dotOpacity);
  setChk('chToggleInner', c.innerEnabled);
  setVal('chSlInLen', c.innerLen); setSpan('chSlInLenV', c.innerLen);
  setVal('chSlInThick', c.innerThick); setSpan('chSlInThickV', c.innerThick);
  setVal('chSlInGap', c.innerGap); setSpan('chSlInGapV', c.innerGap);
  setVal('chSlInAlpha', c.innerOpacity); setSpan('chSlInAlphaV', c.innerOpacity);
  setChk('chToggleOuter', c.outerEnabled);
  setVal('chSlOutLen', c.outerLen); setSpan('chSlOutLenV', c.outerLen);
  setVal('chSlOutThick', c.outerThick); setSpan('chSlOutThickV', c.outerThick);
  setVal('chSlOutGap', c.outerGap); setSpan('chSlOutGapV', c.outerGap);
  setVal('chSlOutAlpha2', c.outerOpacity); setSpan('chSlOutAlpha2V', c.outerOpacity);
  // 颜色高亮
  document.querySelectorAll('.ch-color-swatch[data-color]').forEach(el => {
    el.classList.toggle('active', parseInt(el.dataset.color,10) === c.color);
  });
  // 4 个 group 的 disabled 状态
  const grp = (name, on) => {
    const g = document.querySelector(`.ch-edit-group[data-group="${name}"]`);
    if (g) g.classList.toggle('disabled', !on);
  };
  grp('outline', c.hasOutline);
  grp('dot', c.showDot);
  grp('inner', c.innerEnabled);
  grp('outer', c.outerEnabled);
}

function formatChVal(v) {
  if (typeof v !== 'number') return v;
  if (v === (v | 0)) return String(v);
  return v.toFixed(2);
}

function onChEditorColor(idx) {
  if (!_chCurrent) return;
  _chCurrent.cfg.color = idx;
  _chCurrent.cfg.customHex = null;
  document.querySelectorAll('.ch-color-swatch[data-color]').forEach(el => {
    el.classList.toggle('active', parseInt(el.dataset.color,10) === idx);
  });
  onChEditorChange();
}

function openCrosshairModal() {
  const modal = document.getElementById('crosshairModal');
  modal.classList.remove('hidden');
  renderChPresets();
  renderChSavedList();
  // 没有当前预览的话,默认显示第一个 preset
  if (!_chCurrent) {
    pickCrosshair(CH_PRESETS[0].code, CH_PRESETS[0].name);
  } else {
    renderCrosshair(document.getElementById('chPreviewCanvas'), _chCurrent.cfg);
    renderChParams(_chCurrent.cfg);
  }
}

function renderChPresets() {
  const wrap = document.getElementById('chPresets');
  if (!wrap) return;
  wrap.innerHTML = '';
  CH_PRESETS.forEach(p => {
    const btn = document.createElement('button');
    btn.className = 'ch-preset';
    const c = document.createElement('canvas');
    c.width = 80; c.height = 80;
    const cfg = parseCrosshairCode(p.code);
    renderCrosshair(c, cfg);
    const nm = document.createElement('span');
    nm.className = 'ch-preset-name';
    nm.textContent = p.name;
    btn.appendChild(c);
    btn.appendChild(nm);
    btn.addEventListener('click', () => pickCrosshair(p.code, p.name));
    wrap.appendChild(btn);
  });
}

function renderChSavedList() {
  const list = document.getElementById('chSavedList');
  const countEl = document.getElementById('chSavedCount');
  if (!list || !countEl) return;
  const saved = loadCrosshairs();
  countEl.textContent = saved.length;
  list.innerHTML = '';
  if (saved.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'ch-saved-empty';
    empty.textContent = t('ch_empty') || '尚未保存，粘 code 后点保存按钮';
    list.appendChild(empty);
    return;
  }
  saved.forEach((item, i) => {
    const row = document.createElement('div');
    row.className = 'ch-saved-item';
    const c = document.createElement('canvas');
    c.width = 56; c.height = 56;
    const cfg = parseCrosshairCode(item.code);
    renderCrosshair(c, cfg);
    const meta = document.createElement('div');
    meta.className = 'ch-saved-meta';
    const nm = document.createElement('div');
    nm.className = 'ch-saved-name'; nm.textContent = item.name;
    const cd = document.createElement('div');
    cd.className = 'ch-saved-code'; cd.textContent = item.code;
    meta.appendChild(nm); meta.appendChild(cd);
    const del = document.createElement('button');
    del.className = 'x-btn'; del.innerHTML = ic('trash');
    del.title = '删除'; del.setAttribute('aria-label', '删除');
    del.addEventListener('click', e => {
      e.stopPropagation();
      const arr = loadCrosshairs(), kept = arr.slice();
      arr.splice(i, 1);
      saveCrosshairs(arr);
      renderChSavedList();
      showToast(`删掉了「${item.name}」`, { action: '撤销', run: () => { saveCrosshairs(kept); renderChSavedList(); } });
    });
    row.appendChild(c); row.appendChild(meta); row.appendChild(del);
    row.addEventListener('click', () => pickCrosshair(item.code, item.name));
    list.appendChild(row);
  });
}

function pickCrosshair(code, name) {
  const cfg = parseCrosshairCode(code);
  if (!cfg) return;
  _chCurrent = { code, cfg, name };
  document.getElementById('chInput').value = code;
  document.getElementById('chName').value = name || '';
  renderCrosshair(document.getElementById('chPreviewCanvas'), cfg);
  renderChParams(cfg);
  syncEditorFromCfg();
  document.getElementById('chPreviewLabel').textContent = name || (t('ch_preview') || '预览');
  if (_crosshairOverlayOn) redrawCrosshairOverlayClean();
}

function saveCurrentCrosshair() {
  const code = document.getElementById('chInput').value.trim();
  if (!code) { showToast('请粘 code'); return; }
  const name = document.getElementById('chName').value.trim() || ('准星 ' + new Date().toLocaleString());
  const cfg = parseCrosshairCode(code);
  if (!cfg) { showToast('无法解析 code'); return; }
  const list = loadCrosshairs();
  list.unshift({ name, code, savedAt: Date.now() });
  saveCrosshairs(list);
  renderChSavedList();
  showToast(`已保存：${name}`);
}

function renderChParams(cfg) {
  const wrap = document.getElementById('chParams');
  if (!wrap) return;
  const colorName = cfg.color >= 8 ? `自定义 ${cfg.customHex || ''}` : (['白','绿','黄绿','浅黄绿','黄','青','粉','红'][cfg.color] || '?');
  const rows = [
    ['颜色', `<i class="swatch" style="background:${crosshairColor(cfg)}"></i>${colorName}`],
    ['描边', cfg.hasOutline ? `开 ${(cfg.outlineOpacity*100|0)}%` : '关'],
    ['中心点', cfg.showDot ? `开 ${cfg.dotSize}px` : '关'],
    ['内线', cfg.innerEnabled ? `${cfg.innerLen} × ${cfg.innerThick}，间距 ${cfg.innerGap}` : '关'],
    ['外线', cfg.outerEnabled ? `${cfg.outerLen} × ${cfg.outerThick}，间距 ${cfg.outerGap}` : '关'],
    ['内线透明度', (cfg.innerOpacity*100|0) + '%'],
  ];
  wrap.innerHTML = rows.map(([k,v]) => `<div class="ch-param-row"><span class="ch-param-key">${k}</span><span class="ch-param-val">${v}</span></div>`).join('');
}

// URL hash:#ch=<urlencoded code> 直接打开 modal 显示
function tryCrosshairFromHash() {
  const m = location.hash && location.hash.match(/[#&]ch=([^&]+)/);
  if (!m) return;
  const code = decodeURIComponent(m[1]);
  const cfg = parseCrosshairCode(code);
  if (!cfg) return;
  _chCurrent = { code, cfg };
  setTimeout(() => {
    openCrosshairModal();
    document.getElementById('chInput').value = code;
  }, 600);
}

function setupTemplates() {
  const btn = document.getElementById('templatesBtn');
  if (!btn) return;
  btn.addEventListener('click', openTemplatesPicker);
}

// 模板页:每张卡片就是那套战术摆好的样子(小地图 + 特工站位 + 技能落点),看中了点一下铺到画板
function openTemplatesPicker() {
  const agentOf = n => state.agents.find(a => a.displayName === n);
  const card = (t, i) => {
    const m = state.maps.find(x => x.displayName === t.map);
    const [a, b] = mapLight(m);
    const dot = (x, y, inner, cls, c) => `<span class="${cls}" style="left:${(x * 100).toFixed(1)}%;top:${(y * 100).toFixed(1)}%;--rc:${c}">${inner}</span>`;
    const smokes = (t.smokes || []).map(s => { const ag = agentOf(s.agent); return dot(s.x, s.y, '', 'tpl-smoke', ag ? roleColor(ag) : '#fff'); }).join('');
    const faces = t.agents.map(s => { const ag = agentOf(s.name); return ag ? dot(s.x, s.y, `<img src="${agentIconURL(ag)}" alt="">`, 'tpl-face', roleColor(ag)) : ''; }).join('');
    return `<button type="button" class="tpl-card" data-i="${i}" data-verified="${t.verified ? 1 : 0}" data-map="${escapeHTML(t.map)}" style="--a:${a};--b:${b}">
      <span class="tpl-board">${m ? `<img class="map-shape" src="${mapImg(m)}" alt="" loading="lazy">` : ''}${smokes}${faces}</span>
      <span class="tpl-cap"><b>${escapeHTML(m ? nameOf(m) : t.map)}<i>${escapeHTML(t.name.split('·').slice(1).join('·').trim())}</i>${t.verified ? '<em>经典</em>' : ''}</b>
      <small>${escapeHTML(t.description || t.agents.map(s => { const ag = agentOf(s.name); return ag ? nameOf(ag) : s.name; }).join(' · '))}</small></span>
    </button>`;
  };
  const here = state.currentMap && TEMPLATES.some(t => t.map === state.currentMap.displayName) ? state.currentMap : null;
  const pros = TEMPLATES.filter(t => t.verified).length;
  const d = openSheet({
    title: '战术模板', cls: 'sheet-tpl',
    body: `<div class="seg" role="tablist"><button type="button" class="active" data-f="all">全部 ${TEMPLATES.length}</button><button type="button" data-f="pro">经典 ${pros}</button>${here ? `<button type="button" data-f="here">${escapeHTML(nameOf(here))}</button>` : ''}</div>
      <div class="tpl-grid">${TEMPLATES.map(card).join('')}</div>`,
  });
  d.addEventListener('click', async e => {
    const f = e.target.closest('[data-f]'), c = e.target.closest('[data-i]');
    if (f) {
      d.querySelectorAll('[data-f]').forEach(x => x.classList.toggle('active', x === f));
      d.querySelectorAll('.tpl-card').forEach(x => { x.hidden = f.dataset.f === 'pro' ? x.dataset.verified !== '1' : f.dataset.f === 'here' ? x.dataset.map !== here.displayName : false; });
    } else if (c) {
      const tpl = TEMPLATES[+c.dataset.i];
      const n = canvas.getObjects().filter(o => o.data && !['callout', 'trail'].includes(o.data.type)).length;
      if (n && !await askConfirm(`铺上「${c.querySelector('.tpl-cap b').firstChild.textContent} ${c.querySelector('.tpl-cap i').textContent}」？`, { detail: `当前回合已经摆了 ${n} 个东西，会被换掉。别的回合不动。`, ok: '铺上去' })) return;
      d.close();
      applyTemplate(tpl);
    }
  });
}

async function applyTemplate(tpl) {
  const map = state.maps.find(m => m.displayName === tpl.map);
  if (!map) { showToast(`地图「${tpl.map}」不存在`); return; }
  loadMap(map.uuid);
  await new Promise(r => setTimeout(r, 700));
  // 0.7 秒后地图图片还没回来(慢网第一次用这张图)就再等等,最多 10 秒:
  // 没等到就往上摆的话,图一回来整个画板会被清一遍,模板就白摆了
  await boardSettled();
  const cw = canvas.getWidth(), ch = canvas.getHeight();
  // 清掉当前 user objects(在新模板里重置画板)
  canvas.getObjects().slice()
    .filter(o => !o.data || (o.data.type !== 'callout' && o.data.type !== 'trail'))
    .forEach(o => canvas.remove(o));
  canvas.discardActiveObject();
  for (const spec of tpl.agents) {
    const a = state.agents.find(ag => ag.displayName === spec.name);
    if (a) addAgentToken(a, cw * spec.x, ch * spec.y);
    await new Promise(r => setTimeout(r, 80));
  }
  // 加预设技能位置
  if (tpl.smokes && tpl.smokes.length) {
    await new Promise(r => setTimeout(r, 200));
    for (const sm of tpl.smokes) {
      const a = state.agents.find(ag => ag.displayName === sm.agent);
      const ab = a && a.abilities && a.abilities.find(b => b.slot === sm.slot);
      if (a && ab) addAbilityToken(a, ab, cw * sm.x, ch * sm.y);
      await new Promise(r => setTimeout(r, 80));
    }
  }
  showToast(`已应用模板「${tpl.name}」`);
}

// ================= I18N(资源 displayName 本地化)=================
const LANG_KEY = 'valoplant-lang';
const LANG_CACHE_KEY = 'valoplant-lang-cache-v1';

function loadLangPref() {
  try { return localStorage.getItem(LANG_KEY) || 'zh-CN'; } catch { return 'zh-CN'; }
}
function saveLangPref(lang) {
  try { localStorage.setItem(LANG_KEY, lang); } catch {}
}
function loadLangCache(lang) {
  try {
    const all = JSON.parse(localStorage.getItem(LANG_CACHE_KEY) || '{}');
    return all[lang] || null;
  } catch { return null; }
}
function saveLangCache(lang, data) {
  try {
    const all = JSON.parse(localStorage.getItem(LANG_CACHE_KEY) || '{}');
    all[lang] = { ...data, savedAt: Date.now() };
    localStorage.setItem(LANG_CACHE_KEY, JSON.stringify(all));
  } catch (e) { console.warn('lang cache save failed', e); }
}

async function fetchLocalizedFromAPI(lang) {
  const [m, a, w] = await Promise.all([
    fetch(`https://valorant-api.com/v1/maps?language=${lang}`).then(r => r.json()),
    fetch(`https://valorant-api.com/v1/agents?isPlayableCharacter=true&language=${lang}`).then(r => r.json()),
    fetch(`https://valorant-api.com/v1/weapons?language=${lang}`).then(r => r.json()),
  ]);
  // 只保留必要字段,减小 cache 体积
  return {
    maps: (m.data || []).map(x => ({ uuid: x.uuid, displayName: x.displayName })),
    agents: (a.data || []).map(x => ({
      uuid: x.uuid, displayName: x.displayName, description: x.description,
      abilities: (x.abilities || []).map(ab => ({
        slot: ab.slot, displayName: ab.displayName, description: ab.description,
      })),
    })),
    weapons: (w.data || []).map(x => ({ uuid: x.uuid, displayName: x.displayName })),
  };
}

function applyLocalizedData(data) {
  if (!data) return;
  const mapByUuid = new Map((data.maps || []).map(m => [m.uuid, m]));
  state.maps.forEach(m => {
    const loc = mapByUuid.get(m.uuid);
    if (loc && loc.displayName) m.displayNameLocal = loc.displayName;
  });
  const agentByUuid = new Map((data.agents || []).map(a => [a.uuid, a]));
  state.agents.forEach(a => {
    const loc = agentByUuid.get(a.uuid);
    if (!loc) return;
    if (loc.displayName) a.displayNameLocal = loc.displayName;
    if (loc.description) a.descriptionLocal = loc.description;
    if (Array.isArray(loc.abilities)) {
      (a.abilities || []).forEach((ab, i) => {
        const labi = loc.abilities[i];
        if (!labi) return;
        if (labi.displayName) ab.displayNameLocal = labi.displayName;
        if (labi.description) ab.descriptionLocal = labi.description;
      });
    }
  });
  const weaponByUuid = new Map((data.weapons || []).map(w => [w.uuid, w]));
  state.weapons.forEach(w => {
    const loc = weaponByUuid.get(w.uuid);
    if (loc && loc.displayName) w.displayNameLocal = loc.displayName;
  });
  rebuildLocalizedUI();
}

async function fetchAndMergeLocalizedNames(lang) {
  if (!lang || lang === 'en-US') return;
  if (lang === 'zh-CN' && state.zhData.maps) return applyLocalizedData(state.zhData);   // 随站带的,不用联网
  // 1. 立即用 cache(秒切)
  const cached = loadLangCache(lang);
  if (cached) applyLocalizedData(cached);
  // 2. 后台 fetch 最新数据(可能有新角色/技能)
  try {
    const fresh = await fetchLocalizedFromAPI(lang);
    applyLocalizedData(fresh);
    saveLangCache(lang, fresh);
  } catch (e) {
    if (!cached) console.warn('localized fetch failed', e);
  }
}

function rebuildLocalizedUI() {
  // UI 字符串切换
  applyUILang();
  // map select 用 displayNameLocal 重写 option text
  const sel = document.getElementById('mapSelect');
  if (sel) {
    [...sel.options].forEach(opt => {
      const m = state.maps.find(x => x.uuid === opt.value);
      if (m) opt.textContent = nameOf(m);
    });
  }
  paintCurrentMap();
  // 重建左栏 agent grid / weapon list
  const agentGrid = document.getElementById('agentGrid');
  if (agentGrid) { agentGrid.innerHTML = ''; buildAgentGrid(); }
  const weaponList = document.getElementById('weaponList');
  if (weaponList) { weaponList.innerHTML = ''; buildWeaponList(); }
  // 重建 role chips(因为切语言要换 chip 文字 + 应用 data-i18n)
  setupRoleFilter();
  // dynamic 字符串
  if (canvas) updateObjCount();
  setSaveStatus(localStorage.getItem(STORAGE_KEY) ? 'ok' : 'idle');

  // 重建右栏当前选中 agent 的 ability list(如果有 active)
  const active = canvas && canvas.getActiveObject();
  if (active && active.data && active.data.type === 'agent') {
    updateAbilityPanel(active.data.agentId);
  } else {
    updateSelectionInfo(active);
  }
  refreshLineupList();
}

// ================= TOAST =================
// showToast('已保存')                                   两秒多后自己收
// showToast('已清空 5 个对象', { action: '撤销', run })   带一个能点的动作,多停一会儿
function showToast(text, opt = {}) {
  const el = document.getElementById('toast');
  const { action = '', run = null, duration = action ? 6500 : 2200 } = typeof opt === 'number' ? { duration: opt } : opt;
  el.textContent = text;
  if (action) {
    const b = document.createElement('button');
    b.className = 'toast-act'; b.textContent = action;
    b.addEventListener('click', async () => { hideToast(); await boardSettled(); run(); });
    el.appendChild(b);
  }
  // 有模态窗开着时,页面其余部分在它底下:提示条挪进窗里才看得见、点得到
  (document.querySelector('dialog[open]') || document.body).appendChild(el);
  el.classList.remove('hidden');
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(hideToast, duration);
}
function hideToast() {
  const el = document.getElementById('toast');
  clearTimeout(showToast._timer);
  el.classList.remove('show');
  showToast._timer = setTimeout(() => el.classList.add('hidden'), 250);
}

// ================= 界面内弹窗(代替浏览器自带的 prompt / confirm)=================
// 用原生 <dialog>:焦点锁在窗里、Esc 能关、盖在最上层,都不用自己写。× 和点背景也能关,关掉就从页面里拿走。
function openSheet({ title, lead = '', body = '', foot = '', cls = '' }) {
  const d = document.createElement('dialog');
  d.className = 'sheet ' + cls;
  d.setAttribute('aria-label', title);
  d.innerHTML = `
    <header class="modal-header">
      <div class="sheet-title"><h3>${escapeHTML(title)}</h3>${lead ? `<p>${lead}</p>` : ''}</div>
      <button class="x-btn" type="button" data-close aria-label="关闭">${ic('x')}</button>
    </header>
    <div class="sheet-body">${body}</div>
    ${foot ? `<footer class="sheet-foot">${foot}</footer>` : ''}`;
  d.addEventListener('mousedown', e => { d._downOnBg = e.target === d; });   // 在输入框里按下、拖到外面松手,不算点背景
  d.addEventListener('click', e => { if ((e.target === d && d._downOnBg) || e.target.closest('[data-close]')) d.close(); });
  d.addEventListener('close', () => {
    const toast = document.getElementById('toast');
    if (d.contains(toast)) document.body.appendChild(toast);
    d.remove();
  });
  document.body.appendChild(d);
  if (!d.querySelector('[autofocus]')) { d.tabIndex = -1; d.autofocus = true; }   // 没指定焦点就落在窗本身,不然默认落到 ×,键盘打开时会带一圈框
  d.showModal();
  return d;
}

// 问一句要不要:回来 true / false
function askConfirm(title, { detail = '', ok = '继续', danger = false } = {}) {
  return new Promise(done => {
    const d = openSheet({
      title, cls: 'sheet-ask', body: detail ? `<p class="ask-detail">${escapeHTML(detail)}</p>` : '',
      foot: `<button class="btn" type="button" data-close>取消</button><button class="btn ${danger ? 'btn-danger' : 'btn-main'}" type="button" data-ok autofocus>${escapeHTML(ok)}</button>`,
    });
    let yes = false;
    d.querySelector('[data-ok]').addEventListener('click', () => { yes = true; d.close(); });
    d.addEventListener('close', () => done(yes));
  });
}

// 填几格:回来 { 名字: 值 },取消回来 null。fields 里 options 画成一排可选的小块,chips 是点一下就填进去的建议
function askForm({ title, lead = '', fields, ok = '保存', extra = '' }) {
  return new Promise(done => {
    const row = f => {
      const id = 'ask_' + f.name, v = f.value == null ? '' : String(f.value);
      let ctl;
      if (f.options) ctl = `<div class="pick" role="radiogroup" aria-label="${escapeHTML(f.label)}">${f.options.map(([val, txt]) => `<label><input type="radio" name="${f.name}" value="${escapeHTML(val)}" ${String(val) === v ? 'checked' : ''}><span>${escapeHTML(txt)}</span></label>`).join('')}</div>`;
      else if (f.rows) ctl = `<textarea class="field" id="${id}" name="${f.name}" rows="${f.rows}" placeholder="${escapeHTML(f.placeholder || '')}">${escapeHTML(v)}</textarea>`;
      else ctl = `<input class="field" id="${id}" name="${f.name}" type="${f.type || 'text'}" value="${escapeHTML(v)}" placeholder="${escapeHTML(f.placeholder || '')}" autocomplete="off">`;
      const chips = f.chips ? `<div class="chips">${f.chips.map(c => `<button type="button" class="chip" data-fill="${id}">${escapeHTML(c)}</button>`).join('')}</div>` : '';
      return `<div class="ask-row">${f.label ? `<label for="${id}">${escapeHTML(f.label)}</label>` : ''}${ctl}${chips}</div>`;
    };
    const d = openSheet({
      title, lead, cls: 'sheet-ask', body: `<form id="askForm">${fields.map(row).join('')}</form>`,
      foot: `${extra}<span class="grow"></span><button class="btn" type="button" data-close>取消</button><button class="btn btn-main" type="submit" form="askForm" data-ok>${escapeHTML(ok)}</button>`,
    });
    let out = null;
    const form = d.querySelector('form');
    form.addEventListener('submit', e => { e.preventDefault(); out = Object.fromEntries(new FormData(form)); d.close(); });
    form.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
    d.querySelectorAll('[data-fill]').forEach(b => b.addEventListener('click', () => { const el = d.querySelector('#' + b.dataset.fill); el.value = b.textContent; el.focus(); }));
    const extraBtn = d.querySelector('[data-extra]');
    if (extraBtn) extraBtn.addEventListener('click', () => { out = { _extra: extraBtn.dataset.extra }; d.close(); });
    const firstField = form.querySelector('.field');
    if (firstField) { firstField.focus(); if (firstField.select) firstField.select(); }
    d.addEventListener('close', () => done(out));
  });
}

// 复制不成(没有权限)时,把内容摆出来让人自己选中复制
async function copyText(text, okMsg) {
  try { await navigator.clipboard.writeText(text); showToast(okMsg); return true; }
  catch {
    const d = openSheet({ title: '手动复制一下', lead: '浏览器没给剪贴板权限', cls: 'sheet-ask', body: `<textarea class="field" rows="4" readonly>${escapeHTML(text)}</textarea>` });
    d.querySelector('textarea').select();
    return false;
  }
}

// ================= GUIDE CENTER(攻略中心 / 中文化致敬 3DM)=================
// 6 大栏目:报点 / 特工 / 武器 / 段位 / 术语 / 错误代码
// 数据复用现有 state.maps[].callouts / state.agents[].abilities / state.weapons[]
// + 硬编码段位 / 术语 / 错误代码字典

// ---- Web Speech API:英文术语 / 报点 / 特工名朗读 ----
// 浏览器内置 TTS,无需后端,所有现代浏览器(Chrome/Firefox/Safari/Edge)都支持
// 第一次拿 voices 可能空(异步加载),用 voiceschanged 事件回填
let _enVoice = null;
let _voicesLoaded = false;
function loadVoices() {
  if (!('speechSynthesis' in window)) return;
  const voices = speechSynthesis.getVoices() || [];
  if (voices.length === 0) return;
  _voicesLoaded = true;
  // 优先 Google / Microsoft / Apple 高质量英文 voice
  const priority = ['Google US English', 'Microsoft Aria', 'Microsoft Guy', 'Samantha', 'Karen', 'Alex', 'Daniel'];
  for (const p of priority) {
    const v = voices.find(x => x.name && x.name.indexOf(p) !== -1);
    if (v) { _enVoice = v; return; }
  }
  // 兜底:任何 en 开头的
  _enVoice = voices.find(v => v.lang && /^en/i.test(v.lang)) || null;
}
if ('speechSynthesis' in window) {
  loadVoices();
  speechSynthesis.addEventListener('voiceschanged', loadVoices);
}

function speakText(text, opts = {}) {
  if (!text) return;
  if (!('speechSynthesis' in window)) {
    showToast('当前浏览器不支持语音合成');
    return;
  }
  if (!_voicesLoaded) loadVoices();
  // 停掉上一句,避免叠加
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = opts.lang || 'en-US';
  u.rate = opts.rate || 0.85;  // 稍慢一点让新手听清
  u.pitch = opts.pitch || 1;
  if (_enVoice && (opts.lang || 'en-US').startsWith('en')) u.voice = _enVoice;
  // 播放时给按钮加 .playing 状态
  if (opts.btn) {
    opts.btn.classList.add('playing');
    u.onend = u.onerror = () => opts.btn.classList.remove('playing');
  }
  speechSynthesis.speak(u);
}

// 把朗读按钮渲染成内联元素(<button class="term-speak" data-speak="Entry">🔊</button>)
function speakBtn(enText, title) {
  if (!enText) return '';
  return `<button class="term-speak" data-speak="${escapeHTML(enText)}" title="${escapeHTML(title || ('听 ' + enText + ' 怎么读'))}" aria-label="朗读">${ic('speaker')}</button>`;
}

// 在容器内统一绑定所有 .term-speak 的点击事件
function bindSpeakButtons(root) {
  if (!root) return;
  root.querySelectorAll('.term-speak[data-speak]').forEach(btn => {
    if (btn.dataset.bound) return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', e => {
      e.stopPropagation();
      speakText(btn.dataset.speak, { btn });
    });
  });
}

// 段位 7 大段 × 3 段(Iron→Radiant),百分比为 2025 期参考值
// 段位 — 国服(完美世界)官方译名,从 valorant-api ?language=zh-CN 核对
const RANKS_DATA = [
  { name: '黑铁（Iron）',         en: 'Iron',         tiers: 3, pct: '14%',     color: '#71717a', desc: '新手起步，稳住报点 + 站位即可上分' },
  { name: '青铜（Bronze）',       en: 'Bronze',       tiers: 3, pct: '25%',     color: '#a16207', desc: '开始建立基本经济意识 / 道具理解' },
  { name: '白银（Silver）',       en: 'Silver',       tiers: 3, pct: '27%',     color: '#94a3b8', desc: '人数最多段，枪法 + 配合能脱颖而出' },
  { name: '黄金（Gold）',         en: 'Gold',         tiers: 3, pct: '15%',     color: '#fbbf24', desc: '会用所有特工技能 + 残局意识' },
  { name: '铂金（Platinum）',     en: 'Platinum',     tiers: 3, pct: '10%',     color: '#22d3ee', desc: '套路战术开始流行，有 calling 配合' },
  { name: '钻石（Diamond）',      en: 'Diamond',      tiers: 3, pct: '6%',      color: '#3b82f6', desc: '高手段位，执行力 + lineup 库都需要' },
  { name: '超凡（Ascendant）',    en: 'Ascendant',    tiers: 3, pct: '2.5%',    color: '#10b981', desc: '残局王者，职业半专业入门门槛' },
  { name: '神话（Immortal）',     en: 'Immortal',     tiers: 3, pct: '0.4%',    color: '#a78bfa', desc: '前 0.5%，源能战魂候补' },
  { name: '源能战魂（Radiant）',  en: 'Radiant',      tiers: 1, pct: 'Top 500', color: '#ef4444', desc: '每大区前 500，真·王者' },
];

// 新手必学术语(中英对照 + 国服 + 社区俗称)
// v87: 分类版术语字典(9 大类 ~90 条),包含战术 / 经济 / 道具 / 4 特工 role / 黑话 / 报点 / 系统
const TERMS_CATEGORIES = [
  { id: 'tactic', title: '战术', terms: [
    ['Entry / 开门', '一队第一个进点压枪，通常决斗位（Duelist）担任'],
    ['Anchor / 守点', '防守一人留点拖延 + 留信息让队友轮转'],
    ['Lurk / 潜伏（独狼）', '一人脱离大队，从背后偷袭 / 找信息'],
    ['Rotate / 轮转', '听到对面进攻信号后，从一点跑到另一点'],
    ['Stack / 堆点', '多人挤同一包点蹲守，赌对面打这边'],
    ['Crossfire / 交叉火力', '两人不同角度盯一个点，对面先打谁都暴露'],
    ['Trade / 换命', '队友倒下后立刻把对面击毙，1 换 1 不亏'],
    ['Clutch / 残局', '人数劣势（1v2 ~ 1v5）还能 carry 赢回合'],
    ['Ace / 全场最佳', '一人独自杀光对方 5 人（国服显示 ACE）'],
    ['Pop flash / 即时闪', '闪刚弹出立刻爆，对手几乎没反应时间'],
    ['Wallbang / 穿墙打', '子弹穿墙击杀'],
    ['Prefire / 预瞄开枪', '到拐角前已经按下开火，赌对面位置'],
    ['Peek / 探头', 'Wide peek = 大幅滑出 / Shoulder peek / Jiggle = 假动作摆点'],
    ['Dry swing / 干 swing', '没 utility 强行 swing，极险'],
    ['One-way / 单向烟', '只挡视野一侧，对面看不到你你看得到对面脚'],
    ['Default / 默认站位', '回合开始未交火前的标准站位'],
    ['Fake / 假动作', '故意制造声音 / 扔技能假装攻 A 实际打 B'],
    ['Retake / 回防', '防守方在 plant 后强行夺回包点'],
    ['Hold / 守', '不主动出击，守在某点等对方'],
  ]},
  { id: 'economy', title: '经济', terms: [
    ['Pistol / 手枪局', '每半场第 1 回合，只能买手枪 + 护甲'],
    ['Bonus / 加成局', '手枪赢后第 2 回合，对方只能强买'],
    ['Eco / 经济局', '没钱省钱，通常只买手枪 + 半甲'],
    ['Force / 强买', '钱不够硬买，赌一波抢回合 / 断对面经济'],
    ['Half-buy / 半枪局', '骇灵 / 鬼魅 + 半甲 + 1-2 道具'],
    ['Full-buy / 全枪局', '主步枪（狂徒/幻影）+ 满甲 + 全道具'],
    ['Save / 存枪', '残局打不赢就藏，把枪带到下一回合'],
    ['Anti-eco / 反穷局', '对面 eco 时调整买枪，避免被穷队拼掉'],
    ['Match point / 赛点', '12 回合 BO13，任一方 12 分进入赛点'],
  ]},
  { id: 'tools', title: '道具', terms: [
    ['Spike / 包', 'Valorant 的炸弹，45 秒后爆炸'],
    ['Plant / 下包', '进攻方在 site 安装 spike（国服：下包）'],
    ['Defuse / 拆包', '防守方拆 spike，全拆 7 秒 / 半拆 3.5 秒'],
    ['OP / 大狙', '冥驹（Operator），4700 钱，一枪秒'],
    ['Vandal / 狂徒', '主流步枪，2900 钱，任何距离一枪爆头'],
    ['Phantom / 幻影', '主流步枪，2900 钱，消音 + 高射速，15m 衰减'],
    ['Sheriff / 正义', '手枪，800 钱，大伤害一发爆头'],
    ['Ghost / 鬼魅', '手枪，500 钱，带消音性价比高'],
    ['Spectre / 骇灵', '冲锋枪，1600 钱，经济局首选'],
    ['Util / 道具', '技能（闪 / 烟 / 雷 / 标记）统称'],
    ['Lineup / 烟点', '固定点位丢烟 / 雷 / 道具，瞄已知地标'],
    ['Setup / 布点', 'plant 后用 utility 守包点的布置'],
  ]},
  { id: 'duelist', title: '决斗', subtitle: 'Duelist', terms: [
    ['捷风 / Jett', '日本灵动忍者 · 二段跳 + 烟刀 + 火力大，高机动 entry'],
    ['芮娜 / Reyna', '墨西哥吸血鬼 · 击杀回血 / 隐身，适合 lone wolf'],
    ['不死鸟 / Phoenix', '英国火属性 · 火墙 + 闪 + 复活大，自给自足'],
    ['雷兹 / Raze', '巴西爆破师 · 粉雷 + bot + 风箱 + 火箭炮大'],
    ['夜露 / Yoru', '日本时空 faker · 假脚步 + 传送 + 闪眩'],
    ['霓虹 / Neon', '菲律宾电系 · 加速跑 + 电墙，极速 entry'],
    ['壹决 / Iso', '中国能量挡弹 · 挡弹罩 + 决斗大，1v1 强势'],
    ['幻棱 / Waylay', '泰国光速袭击（新）· 瞬移 + 闪盲，新 entry 神器'],
    ['遐思 / Hush', '新决斗（2026）· 技能：灵光一念 / 念落星移 / 身随念动 / 万念皆空'],
  ]},
  { id: 'initiator', title: '先锋', subtitle: 'Initiator', terms: [
    ['猎枭 / Sova', '俄罗斯弓箭手 · 定位箭 + 无人机，顶级信息收集'],
    ['斯凯 / Skye', '澳洲驯兽师 · 鹰闪 + 狼 + 治疗，三合一'],
    ['铁臂 / Breach', '瑞典机械臂 · 穿墙闪 + 震荡 + 大，墙壁专家'],
    ['K/O / KAY/O', '机器人（国服叫 K/O）· 抑制对方技能 + 闪 + 大'],
    ['黑梦 / Fade', '土耳其噩梦 · prowler 嗅迹 + 恐惧大，黑色版猎枭'],
    ['盖可 / Gekko', '洛杉矶生物兵 · 4 个可复用小宠物（粉夹/雷/闪/拆）'],
    ['钛狐 / Tejo', '哥伦比亚军事（新）· 飞行无人机 + 制导火箭'],
  ]},
  { id: 'sentinel', title: '哨位', subtitle: 'Sentinel', terms: [
    ['贤者 / Sage', '中国治愈者 · 墙 + 减速 + 治疗 + 复活，守点 + retake 神器'],
    ['零 / Cypher', '摩洛哥间谍（国服叫零，不是赛博）· 摄像头 + 金属丝 + 盗摄'],
    ['奇乐 / Killjoy', '德国发明家 · 炮塔 + 蜂群 + 警报，机械守点'],
    ['尚勃勒 / Chamber', '法国军火商 · 瞬移 + 大狙 + 陷阱'],
    ['钢锁 / Deadlock', '挪威北欧（国服叫钢锁，不是禁灭）· 铁丝网 + 声纳 + 捆人大'],
    ['维斯 / Vyse', '神秘技师 · 藤蔓陷阱 + 黑暗大，反 swing 控制'],
    ['禁灭 / Veto', '新哨位（2025）· 陷阱 + 障碍物'],
  ]},
  { id: 'controller', title: '控场', subtitle: 'Controller', terms: [
    ['炼狱 / Brimstone', '美国指挥官 · 三烟 + 火墙 + 轨道炮大，最简单的烟手'],
    ['幽影 / Omen', '暗影特工 · 远程二烟 + 闪 + 瞬移大，机动控烟'],
    ['蝰蛇 / Viper', '美国毒物 · 毒墙 + 毒云 + 大，Breeze/Icebox 神器'],
    ['星礈 / Astra', '加纳星空 · 全图星标（转烟 / 打人 / 吸引），大地图核心'],
    ['海神 / Harbor', '印度水法师 · 水墙 + 水球 + 海神之愤，适合 plant 后控'],
    ['暮蝶 / Clove', '苏格兰小恶魔（国服：暮蝶）· 死后大招瞬移复活'],
    ['迷核 / Miks', '新控场（2025）· 独特烟雾机制'],
  ]},
  { id: 'comms', title: '黑话', terms: [
    ['IGL', 'In-Game Leader，场上指挥官'],
    ['GG / GG WP', 'Good Game / Well Played，赛后礼貌'],
    ['GLHF', 'Good Luck Have Fun，开赛打招呼'],
    ['EZ', 'Easy，赢得太轻松（容易被举报）'],
    ['Top frag', '当场击杀王'],
    ['Frag / Frag out', '击杀'],
    ['Clip / Highlight', '高光剪辑'],
    ['Spray', '连续按住开火（扫射）'],
    ['Tap / 1tap', '点射 / 一枪爆头'],
    ['Dink', '头部命中但没爆头（扣 142）'],
    ['Spam', '穿墙扫射试图打中'],
    ['Solo / Lurker', '独狼，脱离队伍单独行动'],
    ['Stim / 兴奋剂', '高能量状态'],
    ['Smurf', '高分号开小号（违规）'],
    ['Boost', '代打（违规）'],
    ['Throw / Griefing', '故意输 / 搞队友'],
    ['Toxic', '态度差喷队友'],
    ['Dodge', '进 lobby 退出'],
    ['FF / Surrender', 'Forfeit，投降（赛季初不能投）'],
  ]},
  { id: 'callout', title: '报点', terms: [
    ['Site / 包点', 'A / B / C 包点'],
    ['Main / 主道', '进攻方进入 site 的主要通道'],
    ['Long / 长道', '较长的进攻通道（A long / B long）'],
    ['Short / 短道', '较短的进攻通道'],
    ['Mid / 中场', '地图中央区域'],
    ['Heaven / 二楼', '包点上方平台（常 OP 架点）'],
    ['Hell / 一楼', '包点下方低地'],
    ['Back site / 后场', '包点防守方一侧的后排'],
    ['Default / 默认 plant', 'plant 的标准位置'],
    ['Catwalk / 猫道', 'mid 高地通道（Ascent）'],
    ['Nest / 鸟巢', 'Icebox A 的 OP 架点'],
    ['Showers / 澡堂', 'Bind A long 的别名'],
    ['Hookah / 水烟管', 'Bind B 入点'],
    ['Garage / 车库', 'Haven A↔C rotate 通道'],
    ['Spawn / 出生点', '回合起点'],
    ['Lobby / 大厅', '进攻 spawn 前的开阔区'],
    ['Ramp / 斜坡', '通往二楼的斜坡'],
    ['Cubby / 阴位', '角落小阴位'],
    ['Link / Connector', '连接通道（连 mid 和 site）'],
  ]},
  { id: 'system', title: '段位', terms: [
    ['段位 9 段', '黑铁 / 青铜 / 白银 / 黄金 / 铂金 / 钻石 / 超凡 / 神话 / 源能战魂'],
    ['RR / 段位分', 'Rank Rating，每段 100 RR 升段'],
    ['MMR', 'Matchmaking Rating（隐藏分）'],
    ['Placement / 定位赛', '赛季初 5 局，定下初始段位'],
    ['Promo', '升段保护赛（国服无）'],
    ['Decay', '源能战魂长期不打会掉分'],
    ['Vanguard', 'Riot 反作弊系统'],
    ['HWID Ban', '硬件封禁（作弊后设备 ban）'],
    ['DC / Disconnect', '断线；DC 后 reconnect 可进同一局'],
    ['Honor / 荣誉', '赛后给队友点赞'],
    ['Queue / 排队', '匹配中状态（Q）'],
  ]},
];

// 兼容:扁平展开供搜索使用
const TERMS_DATA_FLAT = TERMS_CATEGORIES.flatMap(cat =>
  cat.terms.map(([k, v]) => [k, v, cat.id, cat.icon, cat.title])
);

// 常见错误代码字典(从社区报告归纳)
const ERRORS_DATA = [
  ['VAL 0',     '通用错误', '客户端无法启动 vanguard 反作弊；重启电脑或重装 vanguard'],
  ['VAL 1',     '连接失败', '检查网络 / 防火墙；VPN 用户尝试切回直连'],
  ['VAL 7',     '账户问题', '账户被冻结或被踢，重启客户端尝试重连'],
  ['VAL 19',    '版本不匹配', '客户端版本过低，等 Riot 更新或重新启动'],
  ['VAL 29',    '反作弊未启动', 'vanguard 服务未运行；管理员身份重启 vgc 服务'],
  ['VAL 39',    '平台错误', 'Riot 服务端问题，稍后再试'],
  ['VAL 43',    '连接超时', '断线重连；路由器 / 网线松脱'],
  ['VAL 51',    '区域问题', '区域服务暂停，等官方公告'],
  ['VAL 59',    '账户绑定', '账户须先在 riotgames.com 完成验证'],
  ['VAL 128',   '游戏断线', '强制断线；检查电脑系统时间和网络稳定性'],
  ['VAL 152',   '账号封禁', '账号被反作弊系统封禁，联系官方申诉'],
  ['VAL HARDWARE BAN', '硬件封禁', '通常 vanguard 检测到外挂硬件，设备 ban 需要换硬件'],
];

// 武器类别中文 + 经济用途(国服官方译名,从 valorant-api ?language=zh-CN 核对)
const WEAPON_CATEGORY_GUIDE = {
  'EquippableCategory::Sidearm':   { zh: '副武器（手枪）', desc: '手枪局必备；经济局首选鬼魅（Ghost，500 钱带消音）或正义（Sheriff，800 钱大伤害）' },
  'EquippableCategory::SMG':       { zh: '冲锋枪（SMG）',  desc: '半枪局首选；近距离压制，骇灵（Spectre，1600 钱）性价比超高；蜂刺（Stinger）突进喷射' },
  'EquippableCategory::Shotgun':   { zh: '霰弹枪',       desc: '近身掐角 / 单点防守神器；判官（Judge，1850 钱）自动连喷 / 雄鹿（Bucky，850 钱）远距离开镜' },
  'EquippableCategory::Rifle':     { zh: '步枪',         desc: '全枪局主流；狂徒（Vandal，2900 钱，任何距离一枪爆头）和幻影（Phantom，2900 钱，带消音 + 高射速，15m 外伤害衰减）二选一' },
  'EquippableCategory::Sniper':    { zh: '狙击枪',       desc: '冥驹（Operator / 大狙，4700 钱）一枪秒，需要走位 + 队友 trade；飞将（Marshal）轻狙是穷人首选；莽侠（Outlaw）双发狙' },
  'EquippableCategory::Heavy':     { zh: '重型武器',     desc: '奥丁（Odin，3200 钱）长压穿墙打 / 战神（Ares，1600 钱）控点，机枪类适合死守包点' },
  'EquippableCategory::Melee':     { zh: '近战（小刀）',  desc: '默认武器，切刀比拿枪移速快 12%；小刀杀人额外 + 150 经济' },
};

// ================= LAYERS PANEL(图层显隐)=================
// 按 token data.type 批量切换 visible(底图 / callouts 不受影响)
// 7 类:agent / ability / weapon / marker / draw(arrow+circle+rect+path)/ text / trail
const LAYER_TYPES = {
  agent:   ['agent'],
  ability: ['ability'],
  weapon:  ['weapon'],
  marker:  ['marker'],
  draw:    ['arrow', 'circle', 'rect', 'path'],
  text:    ['text'],
  trail:   ['trail'],
};
const _layerVisible = { agent: true, ability: true, weapon: true, marker: true, draw: true, text: true, trail: true };

function setupLayersPanel() {
  const btn = document.getElementById('layersBtn');
  const panel = document.getElementById('layersPanel');
  const closeBtn = document.getElementById('layersCloseBtn');
  if (!btn || !panel) return;
  btn.addEventListener('click', () => panel.classList.toggle('hidden'));
  if (closeBtn) closeBtn.addEventListener('click', () => panel.classList.add('hidden'));
  panel.querySelectorAll('.layer-row input[type="checkbox"]').forEach(cb => {
    cb.addEventListener('change', () => {
      const layer = cb.dataset.layer;
      _layerVisible[layer] = cb.checked;
      applyLayerVisibility(layer, cb.checked);
    });
  });
  document.getElementById('layersAllOn').addEventListener('click', () => setAllLayers(true));
  document.getElementById('layersAllOff').addEventListener('click', () => setAllLayers(false));
}

function setAllLayers(on) {
  document.querySelectorAll('#layersPanel input[type="checkbox"]').forEach(cb => {
    cb.checked = on;
    _layerVisible[cb.dataset.layer] = on;
  });
  Object.keys(LAYER_TYPES).forEach(k => applyLayerVisibility(k, on));
}

function applyLayerVisibility(layer, visible) {
  const types = LAYER_TYPES[layer] || [];
  let changed = 0;
  canvas.getObjects().forEach(o => {
    if (!o.data || !o.data.type) return;
    if (types.indexOf(o.data.type) === -1) return;
    if (o.data.type === 'callout') return;  // callout 由「CALLOUTS」按钮单独控制
    o.visible = visible;
    changed++;
  });
  if (changed) canvas.requestRenderAll();
}

// 新加 token 时,如果对应图层被关掉,新加的也跟着隐藏
function maybeHideForLayer(obj) {
  if (!obj || !obj.data || !obj.data.type) return;
  for (const [layer, types] of Object.entries(LAYER_TYPES)) {
    if (types.indexOf(obj.data.type) !== -1) {
      if (_layerVisible[layer] === false) obj.visible = false;
      return;
    }
  }
}

function setupGuide() {
  const btn = document.getElementById('guideBtn');
  if (!btn) return;
  btn.addEventListener('click', openGuideModal);
  const modal = document.getElementById('guideModal');
  if (!modal) return;
  modal.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', () => modal.classList.add('hidden')));
  // 6 大栏目切换
  modal.querySelectorAll('.guide-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      modal.querySelectorAll('.guide-tab').forEach(t => t.classList.toggle('active', t === tab));
      renderGuideTab(tab.dataset.gtab);
    });
  });
  // 搜索框
  const search = document.getElementById('guideSearch');
  if (search) {
    search.addEventListener('input', () => {
      const active = modal.querySelector('.guide-tab.active');
      renderGuideTab(active.dataset.gtab, search.value.trim().toLowerCase());
    });
  }
}

function openGuideModal() {
  const modal = document.getElementById('guideModal');
  modal.classList.remove('hidden');
  // 打开时停在地图报点,左边亮着的那一项也要跟着(以前亮的是上次那项,和内容对不上);默认就看当前这张图
  if (state.currentMap && !state.currentMap.isCustom) _guideMapId = state.currentMapId;
  modal.querySelectorAll('.guide-tab').forEach(t => t.classList.toggle('active', t.dataset.gtab === 'callouts'));
  document.getElementById('guideSearch').value = '';
  renderGuideTab('callouts');
}

function renderGuideTab(tab, search = '') {
  const c = document.getElementById('guideContent');
  if (!c) return;
  c.scrollTop = 0;
  switch (tab) {
    case 'callouts': renderGuideCallouts(c, search); break;
    case 'agents':   renderGuideAgents(c, search); break;
    case 'weapons':  renderGuideWeapons(c, search); break;
    case 'ranks':    renderGuideRanks(c, search); break;
    case 'terms':    renderGuideTerms(c, search); break;
    case 'errors':   renderGuideErrors(c, search); break;
    case 'ai':       renderGuideAi(c); break;
  }
  // 统一在切完 tab 后绑定所有 🔊 按钮
  bindSpeakButtons(c);
}

// ====== v83 💬 AI 战术教练(Gemini + Fuse RAG + canvas 上下文)======
const AI_CHAT_KEY = 'valoplant_ai_chat_v1';
const AI_KEY_KEY = 'valoplant_gemini_key';
const AI_MODEL_KEY = 'valoplant_gemini_model';
const AI_GROUNDING_KEY = 'valoplant_gemini_grounding';
// v94: 多 provider 支持(Gemini / OpenAI / Anthropic)
const AI_PROVIDER_KEY = 'valoplant_ai_provider';
const AI_PROVIDER_KEYS = {
  gemini:    'valoplant_gemini_key',
  openai:    'valoplant_openai_key',
  anthropic: 'valoplant_anthropic_key',
};
const AI_PROVIDER_MODELS = {
  gemini:    'valoplant_gemini_model',
  openai:    'valoplant_openai_model',
  anthropic: 'valoplant_anthropic_model',
};
// v95: 自定义 endpoint 覆盖(用于第三方代理如 aipaibox / OpenRouter / 国内中转)
const AI_PROVIDER_BASES = {
  gemini:    'valoplant_gemini_base',
  openai:    'valoplant_openai_base',
  anthropic: 'valoplant_anthropic_base',
};
const PROVIDER_DEFAULT_BASE = {
  gemini:    'https://generativelanguage.googleapis.com',
  openai:    'https://api.openai.com',
  anthropic: 'https://api.anthropic.com',
};
function getProviderBase(p) {
  return (localStorage.getItem(AI_PROVIDER_BASES[p]) || '').trim() || PROVIDER_DEFAULT_BASE[p];
}
const PROVIDER_MODELS = {
  gemini: [
    { value: 'gemini-3.5-pro',        label: '3.5-pro · 最新 · 聪明 · 能联网、能动画板' },
    { value: 'gemini-3.5-flash',      label: '3.5-flash · 最新 · 快 · 能联网、能动画板' },
    { value: 'gemini-3-pro',          label: '3-pro · 能联网、能动画板' },
    { value: 'gemini-3-flash',        label: '3-flash · 能联网、能动画板' },
    { value: 'gemini-2.5-pro',        label: '2.5-pro · 能联网、能动画板' },
    { value: 'gemini-2.5-flash',      label: '2.5-flash · 能联网、能动画板' },
    { value: 'gemini-2.0-flash-exp',  label: '2.0-flash-exp · 免费 · 能联网、能动画板' },
    { value: 'gemini-1.5-flash',      label: '1.5-flash · 不能联网' },
    { value: 'gemini-1.5-pro',        label: '1.5-pro · 不能联网' },
  ],
  openai: [
    { value: 'gpt-4o-mini',  label: 'gpt-4o-mini · 便宜 · 能动画板' },
    { value: 'gpt-4o',       label: 'gpt-4o · 聪明 · 能动画板' },
    { value: 'gpt-4-turbo',  label: 'gpt-4-turbo · 能动画板' },
    { value: 'o1-mini',      label: 'o1-mini · 推理（无工具）' },
  ],
  anthropic: [
    { value: 'claude-3-5-sonnet-20241022', label: 'Claude 3.5 Sonnet · 聪明 · 能动画板' },
    { value: 'claude-3-5-haiku-20241022',  label: 'Claude 3.5 Haiku · 便宜 · 能动画板' },
    { value: 'claude-3-opus-20240229',     label: 'Claude 3 Opus · 顶级' },
  ],
};
const PROVIDER_LABELS = {
  gemini: 'Gemini',
  openai: 'OpenAI',
  anthropic: 'Claude',
};
function getCurrentProvider() {
  return localStorage.getItem(AI_PROVIDER_KEY) || 'gemini';
}
function getProviderKey(p) {
  return (localStorage.getItem(AI_PROVIDER_KEYS[p] || AI_KEY_KEY) || '').trim();
}
function getProviderModel(p) {
  // v95: 自定义 model 优先(代理服务的 model id 不在下拉里)
  const custom = (localStorage.getItem(`valoplant_${p}_custom_model`) || '').trim();
  if (custom) return custom;
  const stored = localStorage.getItem(AI_PROVIDER_MODELS[p] || AI_MODEL_KEY);
  return stored || (PROVIDER_MODELS[p] && PROVIDER_MODELS[p][0]?.value) || '';
}
let _knowledgeBase = null;
let _knowledgeFuse = null;
let _aiStreaming = false;
// v97: AI 操作 pre-snapshot 缓存(用于「↶ 撤销 AI 整条」)
const _aiSnapshots = {};

// v85: Google Search Grounding 仅 gemini-2.0+ 系列支持
function modelSupportsGrounding(model) {
  return /^gemini-2\./.test(model);
}
function isGroundingOn() {
  const raw = localStorage.getItem(AI_GROUNDING_KEY);
  if (raw === null) return true;  // 默认开启
  return raw === '1';
}

async function loadKnowledgeBase() {
  if (_knowledgeBase) return _knowledgeBase;
  try {
    const r = await fetch(`${ASSETS}/data/knowledge.json`);
    if (!r.ok) throw new Error(`${r.status}`);
    _knowledgeBase = await r.json();
    if (typeof Fuse === 'function') {
      _knowledgeFuse = new Fuse(_knowledgeBase, {
        keys: [
          { name: 'title', weight: 2 },
          { name: 'tags', weight: 1.5 },
          { name: 'agents', weight: 1.5 },
          { name: 'content', weight: 1 },
        ],
        threshold: 0.4,
        ignoreLocation: true,
        includeScore: true,
      });
    }
    return _knowledgeBase;
  } catch (e) {
    console.warn('knowledge.json 加载失败', e);
    _knowledgeBase = [];
    return [];
  }
}

function renderGuideAi(c) {
  c.innerHTML = `
    <div class="ai-coach">
      <div class="ai-settings collapsed">
        <button type="button" class="ai-settings-head"><span id="aiSettingsSummary" class="ai-settings-summary"></span>${ic('chev', 'ic-chev')}</button>
        <div class="ai-settings-body">
          <div class="ai-settings-grid">
            <label class="ask-row"><span>Gemini API key</span><input type="password" class="field" id="aiApiKey" placeholder="AIzaSy…，粘贴后自动保存" autocomplete="off"></label>
            <label class="ask-row"><span>模型</span><select id="aiModel" class="field">${PROVIDER_MODELS.gemini.map(m => `<option value="${m.value}">${m.label}</option>`).join('')}</select></label>
          </div>
          <label class="aip-grounding"><span>联网搜索</span><input type="checkbox" class="switch" id="aiGrounding"></label>
          <p class="note">没有 key？<a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener">免费申请</a>。数据不出本机，只和 AI 厂商通信。开了联网搜索，问版本和赛事会附上来源。</p>
        </div>
      </div>
      <div class="ai-messages" id="aiMessages"></div>
      <div class="aip-input-bar">
        <textarea id="aiInput" rows="2" placeholder="问任何战术问题（Enter 发，Shift+Enter 换行）"></textarea>
        <button id="aiClearBtn" class="aip-mic" title="清空对话" aria-label="清空对话">${ic('trash')}</button>
        <button id="aiSendBtn" class="aip-send" aria-label="发送">${ic('send')}</button>
      </div>
      <div class="ai-context" id="aiContext"></div>
    </div>
  `;
  bindAiCoach();
  renderAiMessages();
  loadKnowledgeBase().then(() => updateKbStatus());
  updateKbStatus();
}

// v86: settings 折叠态摘要(一行内联展示当前所有关键状态)
function updateKbStatus() {
  const el = document.getElementById('aiSettingsSummary');
  if (!el) return;
  const hasKey = !!(localStorage.getItem(AI_KEY_KEY) || '').trim();
  const model = localStorage.getItem(AI_MODEL_KEY) || 'gemini-2.0-flash-exp';
  const modelShort = model.replace(/^gemini-/, '');
  const groundingOn = isGroundingOn();
  const groundingSupported = modelSupportsGrounding(model);
  const kbCount = _knowledgeBase ? _knowledgeBase.length : '…';
  el.innerHTML = `<i class="dot ${hasKey ? 'ok' : ''}"></i>${hasKey ? '已填 key' : '还没填 key，点这里展开'}<span>${escapeHTML(modelShort)}</span>${groundingSupported ? `<span>联网${groundingOn ? '开' : '关'}</span>` : ''}<span>知识库 ${kbCount} 条</span>`;
}

function bindAiCoach() {
  const apiInput = document.getElementById('aiApiKey');
  const modelSel = document.getElementById('aiModel');
  const groundingChk = document.getElementById('aiGrounding');
  if (!apiInput || !modelSel) return;
  apiInput.value = localStorage.getItem(AI_KEY_KEY) || '';
  modelSel.value = localStorage.getItem(AI_MODEL_KEY) || 'gemini-2.0-flash-exp';
  if (groundingChk) {
    groundingChk.checked = isGroundingOn();
    groundingChk.disabled = !modelSupportsGrounding(modelSel.value);
  }
  apiInput.addEventListener('input', () => {
    localStorage.setItem(AI_KEY_KEY, apiInput.value.trim());
  });
  modelSel.addEventListener('change', () => {
    localStorage.setItem(AI_MODEL_KEY, modelSel.value);
    if (groundingChk) {
      const supported = modelSupportsGrounding(modelSel.value);
      groundingChk.disabled = !supported;
      if (!supported) groundingChk.checked = false;
    }
    updateKbStatus();
  });
  if (groundingChk) {
    groundingChk.addEventListener('change', () => {
      localStorage.setItem(AI_GROUNDING_KEY, groundingChk.checked ? '1' : '0');
      updateKbStatus();
    });
  }
  document.querySelector('.ai-settings-head').addEventListener('click', () => document.querySelector('.ai-settings').classList.toggle('collapsed'));
  document.getElementById('aiSendBtn').addEventListener('click', sendAiMessage);
  document.getElementById('aiClearBtn').addEventListener('click', () => {
    const kept = localStorage.getItem(AI_CHAT_KEY);
    if (!kept) return;
    localStorage.removeItem(AI_CHAT_KEY);
    renderAiMessages();
    document.getElementById('aiContext').textContent = '';
    showToast('对话清空了', { action: '撤销', run: () => { localStorage.setItem(AI_CHAT_KEY, kept); renderAiMessages(); } });
  });
  const input = document.getElementById('aiInput');
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendAiMessage();
    }
  });
}

// 两处 AI 对话框共用的开场问题
const AI_STARTERS = [
  { icon: 'eye', title: '分析我画板上的战术', q: '分析我现在画板上的战术，告诉我优势、劣势和改进点。' },
  { icon: 'target', title: 'Bind A 包点速攻怎么打？' },
  { icon: 'cloud', title: '炼狱和蝰蛇双烟在 Haven 怎么配合？' },
  { icon: 'trophy', title: '钻石到超凡需要练什么？' },
  { icon: 'globe', title: '最近一次 Valorant patch 改了什么？', sub: '联网' },
  { icon: 'globe', title: '现在 VCT 哪个队伍最强？', sub: '联网' },
];
const aiStarterHTML = s => `<button type="button" class="ai-starter ${s.hero ? 'hero' : ''}" data-q="${escapeHTML(s.q || s.title)}">${ic(s.icon)}<span>${escapeHTML(s.title)}${s.sub ? `<small>${escapeHTML(s.sub)}</small>` : ''}</span></button>`;

function getAiMessages() {
  try { return JSON.parse(localStorage.getItem(AI_CHAT_KEY) || '[]'); }
  catch { return []; }
}
function setAiMessages(msgs) {
  // 最多保留 30 条防止 localStorage 撑爆
  localStorage.setItem(AI_CHAT_KEY, JSON.stringify(msgs.slice(-30)));
}

function renderAiMessages(streamingIndex = -1, containerId = 'aiMessages') {
  const c = document.getElementById(containerId);
  if (!c) return;
  const msgs = getAiMessages();
  if (!msgs.length) {
    // 浮动 panel 用自己的 welcome,这里只处理攻略中心 modal 的
    if (containerId === 'aipMessages') { renderAipWelcome(); return; }
    c.innerHTML = `<div class="ai-welcome">${AI_STARTERS.map(aiStarterHTML).join('')}</div>`;
    // 绑定 chip 点击 → 预填 input + 自动发送
    c.querySelectorAll('.ai-starter').forEach(btn => {
      btn.addEventListener('click', () => {
        const q = btn.dataset.q || btn.textContent;
        const input = document.getElementById('aiInput');
        if (input) {
          input.value = q;
          input.focus();
          sendAiMessage();
        }
      });
    });
    return;
  }
  c.innerHTML = msgs.map((m, i) => {
    const groundingsHTML = formatAiGroundings(m);
    const toolLogHTML = formatAiToolLog(m, i);
    const undoneBadge = m.undone ? ' <span class="tag">已撤销</span>' : '';
    const badges = `${m.toolsUsed && m.toolCalls ? ` <span class="tag" title="这次回答动了画板">动了 ${m.toolCalls} 步画板</span>` : ''}${m.groundingUsed ? ' <span class="tag">联网</span>' : ''}${undoneBadge}`;
    return `<div class="ai-msg ai-msg-${m.role}${m.undone ? ' undone' : ''}">
      <div class="ai-msg-role">${m.role === 'user' ? '我' : '教练'}${badges}</div>
      ${toolLogHTML}
      <div class="ai-msg-text ${i === streamingIndex ? 'streaming' : ''}">${formatAiText(m.text || '')}</div>
      ${groundingsHTML}
    </div>`;
  }).join('');
  c.scrollTop = c.scrollHeight;
}

// v90 / v97: 渲染 tool call log + 撤销 AI 整条按钮
function formatAiToolLog(m, messageIndex) {
  if (!m.toolLog || !m.toolLog.length) return '';
  const rows = m.toolLog.map(t => {
    const icon = t.status === 'ok' ? ic('check') : t.status === 'error' ? ic('x') : '<i class="spin"></i>';
    const argSummary = Object.entries(t.args || {})
      .filter(([k, v]) => k && v != null && v !== '')
      .map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`)
      .join(', ');
    const msg = t.result?.message || t.result?.error || '';
    return `<div class="ai-tool-row ${t.status}">
      <span class="ai-tool-icon">${icon}</span>
      <code class="ai-tool-name">${escapeHTML(t.name)}</code>
      <span class="ai-tool-args">${escapeHTML(argSummary)}</span>
      ${msg ? `<span class="ai-tool-msg">${escapeHTML(msg)}</span>` : ''}
    </div>`;
  }).join('');
  // v97: 如果有 preSnapshot 且有成功操作,加撤销按钮
  const hasOkOps = m.toolLog.some(t => t.status === 'ok' && /^(set_map|add_|new_round|goto_round|apply_template|copy_round|tint_|delete_|clear_)/.test(t.name));
  const undoBtn = (m.hasPreSnap && !m.undone && _aiSnapshots[messageIndex] && hasOkOps)
    ? `<button class="ai-undo-btn" data-msg="${messageIndex}" title="撤销本次 AI 所有画板操作">${ic('undo')}撤销 AI 这次</button>`
    : '';
  return `<div class="ai-tool-log">${rows}${undoBtn}</div>`;
}

// v97: 撤销 AI 整条 — 整套战术(地图、每个回合)退回发问之前的样子。
// 发问之后自己又改过的也会一起退掉,所以留一个「恢复」
async function undoAiMessage(messageIndex) {
  const back = _aiSnapshots[messageIndex];
  if (!back) { showToast('快照已失效（可能重启过）'); return; }
  await boardSettled();
  const again = tacticUndo();
  const mark = undone => {
    const m = getAiMessages();
    if (!m[messageIndex]) return;
    m[messageIndex].undone = undone;
    setAiMessages(m);
    // 浮动面板和攻略中心里的都重画
    ['aipMessages', 'aiMessages'].forEach(id => { if (document.getElementById(id)) renderAiMessages(-1, id); });
  };
  back(); mark(true);
  showToast('退回到问 AI 之前了', { action: '恢复', run: () => { again(); mark(false); } });
}
window.undoAiMessage = undoAiMessage;
// 撤销按钮不写内联 onclick(在不许内联脚本的 CSP 下点了没反应),统一在这里接
document.addEventListener('click', e => {
  const btn = e.target.closest ? e.target.closest('.ai-undo-btn') : null;
  if (btn) undoAiMessage(Number(btn.dataset.msg));
});

// v85: 把 grounding citations 渲染成可点击 chip 链接
function formatAiGroundings(m) {
  if (!m.groundings || !m.groundings.length) return '';
  const chips = m.groundings.slice(0, 6).map((g, idx) =>
    `<a class="ai-citation" href="${escapeHTML(g.uri)}" target="_blank" rel="noopener" title="${escapeHTML(g.title)}">[${idx + 1}] ${escapeHTML((g.title || g.uri).slice(0, 32))}</a>`
  ).join('');
  const queries = (m.queries || []).slice(0, 3).map(q => escapeHTML(q)).join(' · ');
  return `<div class="ai-citations">
    <div class="ai-citations-head">${m.groundings.length} 个来源${queries ? ` · 搜了 ${queries}` : ''}</div>
    <div class="ai-citations-list">${chips}</div>
  </div>`;
}

function formatAiText(text) {
  return escapeHTML(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\n/g, '<br>');
}

async function sendAiMessage(inputId = 'aiInput') {
  if (_aiStreaming) { showToast('正在回答…请稍候'); return; }
  const isPanel = inputId === 'aipInput';
  const messagesId = isPanel ? 'aipMessages' : 'aiMessages';
  const sendBtnId = isPanel ? 'aipSendBtn' : 'aiSendBtn';
  const contextId = isPanel ? 'aipContext' : 'aiContext';
  const input = document.getElementById(inputId);
  const text = input.value.trim();
  if (!text) return;
  // v94: 用当前 provider 的 key
  const provider = getCurrentProvider();
  const apiKey = getProviderKey(provider);
  if (!apiKey) {
    showToast(`请先填 ${PROVIDER_LABELS[provider]} API key`);
    if (isPanel) {
      document.getElementById('aipSettings').classList.remove('hidden');
      document.getElementById('aipApiKey')?.focus();
    } else {
      document.querySelector('.ai-settings').classList.remove('collapsed');
      document.getElementById('aiApiKey').focus();
    }
    return;
  }
  const msgs = getAiMessages();
  msgs.push({ role: 'user', text });
  msgs.push({ role: 'assistant', text: '' });
  // v97: 保存 AI 工具调用前的 canvas 快照,供「↶ 撤销 AI 整条」用
  try {
    const assistantIdx = msgs.length - 1;
    _aiSnapshots[assistantIdx] = tacticUndo();
    msgs[assistantIdx].hasPreSnap = true;
  } catch {}
  setAiMessages(msgs);
  input.value = '';
  renderAiMessages(msgs.length - 1, messagesId);

  const sendBtn = document.getElementById(sendBtnId);
  sendBtn.disabled = true;
  _aiStreaming = true;

  try {
    await loadKnowledgeBase();
    const kbHits = _knowledgeFuse ? _knowledgeFuse.search(text).slice(0, 3) : [];
    const canvasCtx = buildCanvasContext();
    const kbContext = kbHits.map(h =>
      `### [${h.item.id}] ${h.item.title}\n${h.item.content}`
    ).join('\n\n');
    const systemPrompt = buildAiSystemPrompt(canvasCtx, kbContext);

    // 上下文显示
    const ctxEl = document.getElementById(contextId);
    if (ctxEl) {
      const kbTags = kbHits.map(h => `<span class="ai-context-kb">${escapeHTML(h.item.id)}</span>`).join('');
      ctxEl.innerHTML = `带上了:${kbTags || '(知识库里没找到相关的)'} · 画板:${escapeHTML(canvasCtx.summary)}`;
    }

    await callAiStream(systemPrompt, msgs.slice(0, -1), (chunk) => {
      const m = getAiMessages();
      const last = m[m.length - 1];
      if (!last || last.role !== 'assistant') return;
      last.text += chunk;
      setAiMessages(m);
      renderAiMessages(m.length - 1, messagesId);
    }, (grounding) => {
      // v85: 把引用源附到最后一条 assistant 消息
      const m = getAiMessages();
      const last = m[m.length - 1];
      if (!last || last.role !== 'assistant') return;
      if (grounding.groundings && grounding.groundings.length) last.groundings = grounding.groundings;
      if (grounding.queries && grounding.queries.length) last.queries = grounding.queries;
      last.groundingUsed = grounding.used;
      last.toolsUsed = grounding.toolsUsed;
      last.toolCalls = grounding.callsExecuted || 0;
      setAiMessages(m);
    }, (toolEvent) => {
      // v90: 把每次 tool call 加进 message.toolLog + toast
      const m = getAiMessages();
      const last = m[m.length - 1];
      if (!last || last.role !== 'assistant') return;
      last.toolLog = last.toolLog || [];
      if (toolEvent.status === 'pending') {
        last.toolLog.push({ name: toolEvent.name, args: toolEvent.args, status: 'pending' });
      } else {
        // 找到 pending,改成 ok/error
        const pending = last.toolLog.find(t => t.name === toolEvent.name && t.status === 'pending');
        if (pending) {
          pending.status = toolEvent.status;
          pending.result = toolEvent.result;
        } else {
          last.toolLog.push({ name: toolEvent.name, args: toolEvent.args, status: toolEvent.status, result: toolEvent.result });
        }
        // toast 反馈
        const msg = toolEvent.result?.message || toolEvent.result?.error || toolEvent.name;
        if (toolEvent.status === 'ok') showToast(msg);
        else if (toolEvent.status === 'error') showToast(`${toolEvent.name} 没做成：${toolEvent.result?.error || '失败'}`);
      }
      setAiMessages(m);
      renderAiMessages(m.length - 1, messagesId);
    });

    // 流结束,移除 streaming 标记
    renderAiMessages(-1, messagesId);
  } catch (e) {
    // v129: 错误分类 + 友好提示
    const kind = classifyAiError(e);
    const provider = getCurrentProvider();
    const tips = {
      invalid_key: `${PROVIDER_LABELS[provider]} API key 无效。常见原因:复制时混入空格 / 不可见字符 · key 类型选错(Cloud key ≠ AI Studio key)· key 撤销 · 国内访问需翻墙(gemini)。打开设置重新粘贴,或在设置的「高级」里填代理服务的地址。`,
      quota: `配额超限。换免费 tier 模型(gemini-2.0-flash-exp)或等几分钟重试。`,
      server: `${PROVIDER_LABELS[provider]} 服务端 5xx 错误,稍后再试。`,
      network: `网络问题。检查 VPN / 代理。用第三方服务的话,在设置的「高级」里填它的地址。`,
      unknown: `没调用成:${e.message || e}`,
    };
    const m = getAiMessages();
    const last = m[m.length - 1];
    if (last && last.role === 'assistant') {
      last.text = tips[kind] || tips.unknown;
      last.errorKind = kind;
      setAiMessages(m);
    }
    const toastMap = {
      invalid_key: 'API key 无效,到设置里重新粘贴',
      quota: '配额超限,换 2.0-flash-exp 或等几分钟',
      server: '服务端错误,稍后再试',
      network: '网络问题,检查 VPN / 代理',
      unknown: '调用失败',
    };
    showToast(toastMap[kind] || toastMap.unknown);
    renderAiMessages(-1, messagesId);
  } finally {
    sendBtn.disabled = false;
    _aiStreaming = false;
  }
}

// v129: 错误分类
function classifyAiError(err) {
  const msg = String((err && err.message) || err || '').toLowerCase();
  if (/api[_\s]?key[_\s]?(not[_\s]?valid|invalid)/.test(msg) || msg.includes('unauthenticated') || msg.includes('permission_denied') || msg.includes('invalid_argument') || msg.includes('401') || msg.includes('403')) return 'invalid_key';
  if (msg.includes('quota') || msg.includes('429') || msg.includes('rate') || msg.includes('exceeded')) return 'quota';
  if (/\b5\d\d\b/.test(msg) || msg.includes('internal') || msg.includes('unavailable')) return 'server';
  if (msg.includes('fetch') || msg.includes('network') || msg.includes('failed to fetch') || msg.includes('typeerror')) return 'network';
  return 'unknown';
}

function buildCanvasContext() {
  const map = state.maps && state.maps.find(m => m.uuid === state.currentMapId);
  const mapName = map ? nameOf(map) : (state.currentMapName || '未选');
  const agentsSet = new Set();
  if (canvas) {
    canvas.getObjects().forEach(o => {
      if (!o.data || o.data.type !== 'agent') return;
      const a = state.agents.find(x => x.uuid === o.data.agentId);
      if (a) agentsSet.add(nameOf(a));
    });
  }
  const agents = [...agentsSet];
  const roundN = (state.currentRoundIndex || 0) + 1;
  const roundTotal = (state.rounds || []).length || 1;
  const objCount = canvas ? canvas.getObjects().length : 0;
  const summary = `${mapName}${agents.length ? ' · ' + agents.join('/') : ''} · 第${roundN}/${roundTotal}步 · ${objCount}对象`;
  const detail = `地图:${mapName}\n特工:${agents.join(' / ') || '(未放置)'}\n回合:第 ${roundN} / ${roundTotal} 步\n画板对象数:${objCount}`;
  return { mapName, agents, roundN, roundTotal, objCount, summary, detail };
}

function buildAiSystemPrompt(canvasCtx, kbContext) {
  const model = localStorage.getItem(AI_MODEL_KEY) || 'gemini-2.0-flash-exp';
  const groundingAvailable = isGroundingOn() && modelSupportsGrounding(model);
  const toolsAvailable = modelSupportsTools(model);
  // v156: 动态计算工具数,避免手动维护数字
  let toolCount = 0;
  try {
    const decls = typeof getAiToolDecls === 'function' ? getAiToolDecls() : [];
    toolCount = (decls[0] && decls[0].functionDeclarations && decls[0].functionDeclarations.length) || 0;
  } catch {}
  // v90 / v91: 工具调用说明
  const toolsNote = toolsAvailable
    ? `\n\n【🤖 工具集(共 ${toolCount} 个工具)— 你可以直接控制战术板】\n\n**地图 / 内容**:\n- set_map(map), list_callouts(), get_canvas_state()\n- request_screenshot() — 把当前画板**作为图像**附给你看(视觉分析更准)\n\n**摆 token**(callout 名定位):\n- add_agent(agent, location), add_marker(marker_type, location)\n- add_arrow(from, to, color?), add_text(text, location)\n\n**摆 token**(归一化坐标 0-1,精确定位):\n- add_agent_at(agent, x, y), add_arrow_at(from_x, from_y, to_x, to_y, color?)\n- add_text_at(text, x, y)\n\n**操作已有 token**:\n- tint_agent(agent, color) — 染色(red/yellow/green/blue/purple,分 A/B 组)\n- delete_selected() — 删用户选中的对象\n- clear_arrows() / clear_agents() / clear_canvas() — 选择性清空\n\n**回合**:\n- new_round(name?), goto_round(round_index)\n\n**复用 / 保存**:\n- list_templates() — 20 个预设战术\n- apply_template(template_index) — 一键铺\n- save_as_lineup(name, type?, site?, difficulty?, description?, tags?) — **AI 自己满意时,主动保存好战术供用户复用**\n\n**Marker 类型**:\nspotted(视野)/dead(死位)/danger(危险)/unknown(不明)/target(目标)/plant(包点)/star(重点)/pin(集合)\n\n**何时调用**:\n- 「画 / 在板子上 / 给我画出来 / show me / 执行 / 布置 / 演示」→ **主动调工具**\n- 「我画板上战术怎么样 / 看看现在画的 / 给反馈」→ **优先 request_screenshot 看图**(视觉更准),否则 get_canvas_state\n- 「有没有现成战术」→ list_templates → apply_template\n- 「这套战术保存下来」/ AI 觉得画好了一个高质量战术 → save_as_lineup\n- 不确定 callout → list_callouts\n\n**多回合规划**(完整战术):\n回合 1 进攻 → new_round('post-plant') 守 plant → new_round('retake')(可选)防守 retake。goto_round 可回编旧 round。\n\n**重要**:agent 用国服中文名;location 用 callout 名(英 / 中别名)或归一化 (0-1);工具失败会回传错误,按错误自动重试;一次响应可调多个工具。\n${groundingAvailable ? '- Gemini 限制:工具与搜索不能同时;问 patch/meta 实时问题请关工具单独搜。\n' : ''}`
    : '';
  const groundingNote = groundingAvailable && !toolsAvailable
    ? `\n\n【时效性策略】\n你启用了 Google Search Grounding。**遵守以下分层**:\n- **基础原理 / callout 报点 / 准心 / 听声 / 经济原理 / 段位心态** → 用下方"本地知识库片段"回答(快且权威);\n- **当前 patch / 最新 meta / 强势阵容 / pro 比赛 / pro player 选位 / 新特工玩法 / 武器伤害平衡** → **必须调用 Google 搜索**,优先 Riot 官网、VLR.gg、Reddit r/VALORANT、微博、官方 Esports 站。回答必须基于搜索结果,附原始来源。\n- 本地知识库中"中效"层(tier=mid)的 set-play / combo 来自 patch 9.05,如果用户问"现在 meta 是不是变了 / xxx 还能这么打吗",**搜一下当前是否仍有效**;\n- 不确定时间敏感性时,**宁可搜也别瞎答**。`
    : '';
  // v102: 注入用户偏好(段位 / role / 地图)
  const userPrefs = (localStorage.getItem('valoplant_user_prefs') || '').trim();
  const userPrefsNote = userPrefs ? `\n\n【👤 用户偏好(推荐战术按此定制)】\n${userPrefs}\n` : '';
  return `你是 Valorant 战术教练。回答必须**中文**,严格使用**国服(完美世界)译名**:

**特工 30 个白名单**:
捷风 / 芮娜 / 不死鸟 / 雷兹 / 夜露 / 霓虹 / 壹决 / 幻棱 / 猎枭 / 斯凯 / 铁臂 / K/O / 黑梦 / 盖可 / 钛狐 / 贤者 / 零(Cypher 国服叫"零",不是"赛博")/ 奇乐 / 尚勃勒 / 钢锁 / 维斯 / 禁灭 / 炼狱 / 幽影 / 蝰蛇 / 星礈 / 海神 / 暮蝶 / 迷核 / 遐思

**段位**:黑铁 / 青铜 / 白银 / 黄金 / 铂金 / 钻石 / 超凡 / 神话 / 源能战魂

**武器**:狂徒 / 幻影 / 冥驹 / 正义 / 鬼魅 / 骇灵 / 判官 / 雄鹿 / 奥丁 / 战神 / 戍卫 / 獠犬 / 飞将 / 莽侠 / 悍狼

**❌ 绝对禁词**(出现一次都是错):永猎双子 / 守望者 / 赛博 / Caelyn / 暴徒 / 警长 / 歌剧手 / 法官 / 短管 / 短炮 / 雷神

【当前画板状态】
${canvasCtx.detail}

${kbContext ? `【检索到的知识库片段(每条标 tier=long/mid;mid 来自 patch 9.05)】\n${kbContext}\n` : ''}${userPrefsNote}${toolsNote}${groundingNote}

回答要可执行(具体步骤 / 时机 / 位置 / 报点),避免空话。可用 Markdown:**加粗** 关键点,\`代码\` 标注按键/快捷键。回答控制在 200-400 字。`;
}

// v84 / v89 🎯 右键画板对象 → 直接问浮动 AI 教练(更轻量,不打开攻略中心)
function askAiAboutSelection() {
  const target = canvas.getActiveObject();
  const question = buildAskAiQuestion(target);
  document.getElementById('contextMenu')?.classList.add('hidden');
  openFloatingAi();
  setTimeout(() => {
    const input = document.getElementById('aipInput');
    if (!input) return;
    input.value = question;
    input.focus();
    const hasKey = (localStorage.getItem(AI_KEY_KEY) || '').trim();
    if (hasKey) {
      sendAiMessage('aipInput');
    } else {
      showToast('已预填问题 · 请填 Gemini API key 再发送');
      document.getElementById('aipSettings')?.classList.remove('hidden');
      document.getElementById('aipApiKey')?.focus();
    }
  }, 80);
}

function buildAskAiQuestion(target) {
  const map = state.maps && state.maps.find(m => m.uuid === state.currentMapId);
  const mapName = map ? nameOf(map) : (state.currentMapName || '当前地图');
  if (!target) {
    return `分析我现在画板上的战术（地图：${mapName}），告诉我优势、劣势和改进点。`;
  }
  const data = target.data || {};
  // 多选 ActiveSelection — 看里面有哪些特工
  if (target.type === 'activeSelection') {
    const agents = new Set();
    target.getObjects().forEach(o => {
      if (o.data?.type === 'agent') {
        const a = state.agents.find(x => x.uuid === o.data.agentId);
        if (a) agents.add(nameOf(a));
      }
    });
    if (agents.size >= 2) {
      return `${[...agents].join(' + ')} 这个组合在 ${mapName} 怎么配合？推荐一套 set-play（进攻或防守皆可），要可执行（具体技能位置、时机、报点）。`;
    }
    if (agents.size === 1) {
      return `${[...agents][0]} 在 ${mapName} 怎么玩？重点说技能 combo + 推荐站位。`;
    }
    return `分析我画板上选中的这些对象（地图：${mapName}），给出战术建议。`;
  }
  if (data.type === 'agent') {
    const agent = state.agents.find(x => x.uuid === data.agentId);
    const name = agent ? nameOf(agent) : '该特工';
    return `${name}在 ${mapName} 怎么玩？重点说：常用技能 combo、推荐站位、与队友的配合。`;
  }
  if (data.type === 'ability') {
    const agent = state.agents.find(x => x.uuid === data.agentId);
    const ability = agent && agent.abilities && agent.abilities.find(a => a.slot === data.abilitySlot);
    const aName = agent ? nameOf(agent) : '该特工';
    const abName = ability ? nameOf(ability) : '该技能';
    return `${aName}的${abName}在 ${mapName} 这个位置丢效果好吗？如果不好有哪些更优点位？用什么时机扔？`;
  }
  if (data.type === 'weapon') {
    const w = state.weapons.find(x => x.uuid === data.weaponId);
    const name = w ? nameOf(w) : '该武器';
    return `${name}在 ${mapName} 哪些位置最实用？推荐架点和打法，优劣势对比同价位武器。`;
  }
  if (data.type === 'marker') {
    return `这个标记在 ${mapName} 表示什么场景？这套战术怎么衍生？`;
  }
  if (data.type === 'arrow' || data.type === 'circle' || data.type === 'rect' || data.type === 'text') {
    return `我在 ${mapName} 上画了这个标注，帮我看看战术意图是否合理，有没有更好的执行方式？`;
  }
  return `分析我现在画板上的战术（地图：${mapName}），告诉我优势、劣势和改进点。`;
}

// ====== v90 🤖 AI Tool Calling — AI 控制战术板 ======

// 工具声明(Gemini Function Calling schema)
function getAiToolDecls() {
  const agentNames = state.agents && state.agents.length
    ? state.agents.map(a => nameOf(a)).join(' / ')
    : '捷风/芮娜/不死鸟/雷兹/夜露/霓虹/壹决/幻棱/猎枭/斯凯/铁臂/K/O/黑梦/盖可/钛狐/贤者/零/奇乐/尚勃勒/钢锁/维斯/禁灭/炼狱/幽影/蝰蛇/星礈/海神/暮蝶/迷核/遐思';
  return [{
    functionDeclarations: [
      {
        name: 'set_map',
        description: '切换到指定 Valorant 地图。用户问某地图战术时先调用。',
        parameters: { type: 'object',
          properties: { map: { type: 'string', description: '地图英文名: Bind / Haven / Split / Ascent / Icebox / Breeze / Fracture / Pearl / Lotus / Sunset / Abyss / Corrode / Summit' } },
          required: ['map'],
        },
      },
      {
        name: 'list_maps',
        description: '列所有可用地图(中英文名),用户问「有什么地图」/「切到 XX」前不确定时调',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'list_agents_on_canvas',
        description: '简化版 — 只返回当前画板上的特工列表(名 / role / callout 位置)。比 get_canvas_state 更聚焦,用户问阵容时调。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'list_callouts',
        description: '列出当前地图所有 callout 名(确认能放哪些位置)。不确定 location 时先调。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'add_agent',
        description: '在指定 callout 添加特工 token。必须 set_map 后。',
        parameters: { type: 'object',
          properties: {
            agent: { type: 'string', description: '特工国服中文名,白名单: ' + agentNames },
            location: { type: 'string', description: 'Callout 名,如 "A Short" / "A 短" / "Mid" / "B Default" / "Hookah"' },
          },
          required: ['agent', 'location'],
        },
      },
      {
        name: 'add_arrow',
        description: '从一个 callout 画箭头到另一个(进攻 / 移动路径)。可选 from_agent/to_agent 绑 token 跟动;style 实线/虚线/点线;width 粗细。',
        parameters: { type: 'object',
          properties: {
            from_location: { type: 'string' },
            to_location: { type: 'string' },
            from_agent: { type: 'string', description: '可选 — 起点绑指定特工 token(中文名),token 移动时箭头跟动' },
            to_agent: { type: 'string', description: '可选 — 终点绑指定特工 token(中文名)' },
            color: { type: 'string', description: '可选: red/green/blue/yellow/purple,默认紫色' },
            style: { type: 'string', description: '可选: solid(实线,默认)/ dashed(虚线,常表示移动)/ dotted(点线,常表示视野)' },
            width: { type: 'string', description: '可选: thin(2)/ normal(3,默认)/ thick(5)' },
          },
          required: ['from_location', 'to_location'],
        },
      },
      {
        name: 'zoom_to_callout',
        description: '把画板视图缩放并聚焦到某 callout 附近(配合 highlight_callout 给用户看细节)。',
        parameters: { type: 'object',
          properties: {
            callout_name: { type: 'string' },
            zoom: { type: 'number', description: '缩放比例 1.5-3,默认 2' },
          },
          required: ['callout_name'],
        },
      },
      {
        name: 'reset_zoom',
        description: '复位画板视图(zoom 1.0,viewport 居中)',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'highlight_callout',
        description: '临时高亮某 callout 位置(脉冲圈 + 2 秒后消失),指向画板某点给用户看「这里」时用。',
        parameters: { type: 'object',
          properties: {
            callout_name: { type: 'string' },
            color: { type: 'string', description: 'red/yellow/purple,默认 yellow' },
          },
          required: ['callout_name'],
        },
      },
      {
        name: 'add_circle',
        description: '在 callout 位置画圆形区域(标烟雾范围 / 包点 / 警戒区)。fill 半透明填充。',
        parameters: { type: 'object',
          properties: {
            location: { type: 'string' },
            radius: { type: 'number', description: '半径像素,默认 50' },
            color: { type: 'string', description: 'red/green/blue/yellow/purple/orange' },
            fill: { type: 'boolean', description: 'true = 半透明填充,false = 只描边(默认)' },
          },
          required: ['location'],
        },
      },
      {
        name: 'add_rect',
        description: '在 callout 位置画矩形区域(标墙体 / 站位区 / 防守区)',
        parameters: { type: 'object',
          properties: {
            location: { type: 'string' },
            width: { type: 'number', description: '宽像素,默认 80' },
            height: { type: 'number', description: '高像素,默认 50' },
            color: { type: 'string' },
            fill: { type: 'boolean' },
          },
          required: ['location'],
        },
      },
      {
        name: 'add_text',
        description: '在 callout 位置加文字标注(如 "Plant 点" / "OP 架点")',
        parameters: { type: 'object',
          properties: {
            text: { type: 'string' },
            location: { type: 'string' },
          },
          required: ['text', 'location'],
        },
      },
      {
        name: 'set_layer',
        description: '控制画板某类对象的图层显隐。隐藏 callout 看 token 更清,隐藏 trail 看箭头清晰。',
        parameters: { type: 'object',
          properties: {
            type: { type: 'string', description: 'agent / ability / weapon / marker / draw / text / trail' },
            visible: { type: 'boolean', description: 'true=显示,false=隐藏' },
          },
          required: ['type', 'visible'],
        },
      },
      {
        name: 'reorder_round',
        description: '调整回合顺序(swap 两个回合位置)',
        parameters: { type: 'object',
          properties: {
            from_index: { type: 'integer' },
            to_index: { type: 'integer' },
          },
          required: ['from_index', 'to_index'],
        },
      },
      {
        name: 'delete_round',
        description: '删除指定回合(只剩 1 个时不允许)',
        parameters: { type: 'object',
          properties: { round_index: { type: 'integer' } },
          required: ['round_index'],
        },
      },
      {
        name: 'set_token_size',
        description: '改全局 token 大小(0.5 = 小 / 1 = 默认 / 1.5 = 大 / 2 = 最大)',
        parameters: { type: 'object',
          properties: { scale: { type: 'number', description: '0.5 - 2,默认 1' } },
          required: ['scale'],
        },
      },
      {
        name: 'list_round_notes',
        description: '列所有回合的 note 解说备注。用于检查每回合解说是否齐全。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'set_round_note',
        description: '给指定回合设置演示备注(演示模式播放该回合时,屏幕顶部显示)。用于解说战术每步意图。',
        parameters: { type: 'object',
          properties: {
            round_index: { type: 'integer', description: '回合索引,从 0 开始(留空 = 当前回合)' },
            note: { type: 'string', description: '回合备注文本,如 "开局炼狱烟 A heaven, 捷风跳点入场"' },
          },
          required: ['note'],
        },
      },
      {
        name: 'new_round',
        description: '新增一个回合(用于多回合规划:进攻 → post-plant → retake)',
        parameters: { type: 'object',
          properties: { name: { type: 'string', description: '回合名,如 "执行" / "post-plant" / "retake" / "守 A"' } },
        },
      },
      {
        name: 'set_demo_speed',
        description: '改演示播放速度(0.5x/1x/1.5x/2x/4x)',
        parameters: { type: 'object',
          properties: { speed: { type: 'string', description: '0.5x / 1x / 1.5x / 2x / 4x' } },
          required: ['speed'],
        },
      },
      {
        name: 'duplicate_token',
        description: '复制某特工 token 到旁边(同 agent 第 2 个,常用于「假设有两个炼狱守不同点」演示)',
        parameters: { type: 'object',
          properties: { agent: { type: 'string' } },
          required: ['agent'],
        },
      },
      {
        name: 'start_demo',
        description: '进入演示模式(全屏 + 隐藏 UI),适合给队友讲战术。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'pause_demo',
        description: '暂停 / 播放演示(toggle #demoPlayPause)',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'random_agent',
        description: '随机推荐 1 个特工(可选按 role 过滤 Duelist/Initiator/Sentinel/Controller)',
        parameters: { type: 'object',
          properties: { role: { type: 'string', description: 'Duelist / Initiator / Sentinel / Controller,留空=任意' } },
        },
      },
      {
        name: 'play_rounds',
        description: '触发顺序播放所有回合(token 滑动动画 + 自动切换),适合演示。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'goto_round_by_name',
        description: '按 name 切回合(模糊匹配),如 goto_round_by_name("post-plant")',
        parameters: { type: 'object',
          properties: { name: { type: 'string' } },
          required: ['name'],
        },
      },
      {
        name: 'goto_round',
        description: '切到指定回合编辑(多回合战术规划时用)',
        parameters: { type: 'object',
          properties: { round_index: { type: 'integer', description: '回合索引(从 0 开始)' } },
          required: ['round_index'],
        },
      },
      {
        name: 'generate_share_url',
        description: '生成当前战术的分享 URL + iframe 嵌入代码(数据走 URL hash, gzip+base64),用户可直接复制贴 Reddit/Discord/博客。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'export_json',
        description: '导出当前战术为 JSON(可被其他实例 import)。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'add_label_between',
        description: '在两个特工 token 中间画文字标签(标 combo / 配合关系)',
        parameters: { type: 'object',
          properties: {
            text: { type: 'string', description: '标签文字,如 "双烟配合" / "互相 trade"' },
            agent1: { type: 'string', description: '第 1 个特工中文名' },
            agent2: { type: 'string', description: '第 2 个特工中文名' },
          },
          required: ['text', 'agent1', 'agent2'],
        },
      },
      {
        name: 'export_markdown',
        description: '把当前战术(地图 / 阵容 / 回合 / token 位置 / 截图)一键导出为 Markdown 报告,自动 download .md 文件给用户。用户问「导出 / 保存战术为文档 / 生成报告」时调。',
        parameters: { type: 'object',
          properties: {
            title: { type: 'string', description: '战术标题,可选(默认从 map + 时间生成)' },
            include_screenshot: { type: 'boolean', description: '是否嵌入 canvas 截图 base64,默认 true' },
          },
        },
      },
      {
        name: 'system_status',
        description: '整体状态总览(地图/特工/回合/AI 配置/知识库/Lineup 库),用户问「现在情况是什么」时调',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'suggest_next_action',
        description: '本地分析画板当前状态,返回结构化推荐(无 AI 调用)。AI 自己调它做前置决策检查。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'analyze_team_comp',
        description: '查阵容平衡 — 统计画板上每类 role(Duelist 决斗/Initiator 先锋/Sentinel 哨位/Controller 控场)各几个特工。用户摆完阵容后调,告诉用户缺哪类。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'add_ability',
        description: '在 callout 位置加技能 token(烟雾 / 闪光 / 雷 / 陷阱 / 大招)。先 set_map 再 add_agent 再 add_ability。',
        parameters: { type: 'object',
          properties: {
            agent: { type: 'string', description: '特工国服中文名(技能必须属于该特工)' },
            ability: { type: 'string', description: '技能 slot(Ability1/Ability2/Grenade/Ultimate)或技能 displayName(如"瘴云"/"窃听"/"火墙")' },
            location: { type: 'string', description: 'Callout 名或中文别名' },
          },
          required: ['agent', 'ability', 'location'],
        },
      },
      {
        name: 'add_player_route',
        description: '给特工画一条多段路径(N 个 callout 之间画 N-1 段曲线箭头),如 spawn→mid→A site',
        parameters: { type: 'object',
          properties: {
            agent: { type: 'string', description: '可选 — 起点绑此特工 token,移动时整路径跟动' },
            waypoints: { type: 'array', description: '途经 callout 名数组,至少 2 个',
              items: { type: 'string' } },
            color: { type: 'string' },
            style: { type: 'string', description: 'solid / dashed / dotted' },
          },
          required: ['waypoints'],
        },
      },
      {
        name: 'add_curved_arrow',
        description: '画曲线箭头(贝塞尔弧线,符合 set-play 真实路径)。可选 from_agent/to_agent 绑 token,style/width 同 add_arrow。',
        parameters: { type: 'object',
          properties: {
            from_location: { type: 'string' },
            to_location: { type: 'string' },
            from_agent: { type: 'string' },
            to_agent: { type: 'string' },
            curvature: { type: 'number', description: '弧度 0-1,默认 0.3' },
            color: { type: 'string' },
            style: { type: 'string', description: 'solid / dashed / dotted' },
            width: { type: 'string', description: 'thin / normal / thick' },
          },
          required: ['from_location', 'to_location'],
        },
      },
      {
        name: 'copy_round',
        description: '复制当前回合所有 token 到一个新回合(多回合规划必备:进攻→post-plant 时不用重新摆 5 特工)',
        parameters: { type: 'object',
          properties: { name: { type: 'string', description: '新回合名,如 "post-plant" / "retake"' } },
        },
      },
      {
        name: 'create_smoke_lineup',
        description: '一键画完整烟点 lineup:agent 站位 + 烟雾落点 + 紫色虚线瞄准辅助。一个工具替代 3 次 add 调用。',
        parameters: { type: 'object',
          properties: {
            agent: { type: 'string', description: '特工国服中文名(必须是控场位有烟技能,炼狱/幽影/蝰蛇/星礈/海神/暮蝶)' },
            stand_location: { type: 'string', description: '特工站位 callout(扔烟的位置)' },
            smoke_location: { type: 'string', description: '烟雾落点 callout(目标点)' },
          },
          required: ['agent', 'stand_location', 'smoke_location'],
        },
      },
      {
        name: 'batch_add_agents',
        description: '一次性摆放多个特工(比单独 add_agent N 次少 N-1 轮 agentic loop)。',
        parameters: { type: 'object',
          properties: {
            team: { type: 'array', description: '特工数组,每条 {agent, location}',
              items: { type: 'object',
                properties: {
                  agent: { type: 'string', description: '特工国服中文名' },
                  location: { type: 'string', description: 'callout 名' },
                },
                required: ['agent', 'location'],
              },
            },
          },
          required: ['team'],
        },
      },
      {
        name: 'add_marker',
        description: '加战术标记(视野/死位/危险/不明/目标/包点/重点/集合)。',
        parameters: { type: 'object',
          properties: {
            marker_type: { type: 'string', description: 'spotted(视野)/dead(死位)/danger(危险)/unknown(不明)/target(目标)/plant(包点)/star(重点)/pin(集合)' },
            location: { type: 'string', description: 'Callout 名或中文别名' },
          },
          required: ['marker_type', 'location'],
        },
      },
      {
        name: 'swap_token_positions',
        description: '交换两个特工 token 的位置(假设「如果他俩换一下站位」)',
        parameters: { type: 'object',
          properties: {
            agent1: { type: 'string' },
            agent2: { type: 'string' },
          },
          required: ['agent1', 'agent2'],
        },
      },
      {
        name: 'move_token',
        description: '移动现有特工 token 到新位置。绑 token 的箭头会自动跟动。',
        parameters: { type: 'object',
          properties: {
            agent: { type: 'string', description: '特工国服中文名' },
            location: { type: 'string', description: '新 callout 位置(中英文 / 中文别名)' },
          },
          required: ['agent', 'location'],
        },
      },
      {
        name: 'set_token_label',
        description: '给特工 token 加文字标签(显示在 token 顶部,如 Anchor/Lurker/Entry/Trade/Hold)',
        parameters: { type: 'object',
          properties: {
            agent: { type: 'string', description: '特工国服中文名' },
            label: { type: 'string', description: '标签文字,空字符串清除' },
          },
          required: ['agent', 'label'],
        },
      },
      {
        name: 'tint_agent',
        description: '给某特工 token 染色(分 A/B 组等)。color 用 red/yellow/green/blue/purple,空字符串清色。',
        parameters: { type: 'object',
          properties: {
            agent: { type: 'string', description: '特工国服中文名' },
            color: { type: 'string', description: 'red/yellow/green/blue/purple 或 空字符串清色' },
          },
          required: ['agent', 'color'],
        },
      },
      {
        name: 'select_agent',
        description: '选中画板上某特工 token(让用户看到 AI 在指哪个,可配合 delete_selected/染色)',
        parameters: { type: 'object',
          properties: { agent: { type: 'string', description: '特工国服中文名' } },
          required: ['agent'],
        },
      },
      {
        name: 'rename_round',
        description: '修改回合名称',
        parameters: { type: 'object',
          properties: {
            round_index: { type: 'integer' },
            name: { type: 'string' },
          },
          required: ['round_index', 'name'],
        },
      },
      {
        name: 'delete_selected',
        description: '删除当前选中的对象(用户先选,你再调)',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'clear_arrows',
        description: '只清空所有箭头(保留 token 和文字)',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'clear_agents',
        description: '只清空所有特工 token(保留箭头/文字/技能)',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'add_agent_at',
        description: '用归一化坐标(0-1)添加特工 token。当 callout 名不够精确时用,比如要放在某个 callout 偏移位置。',
        parameters: { type: 'object',
          properties: {
            agent: { type: 'string', description: '特工国服中文名' },
            x: { type: 'number', description: '归一化 x 坐标 0-1(0=左,1=右)' },
            y: { type: 'number', description: '归一化 y 坐标 0-1(0=上,1=下)' },
          },
          required: ['agent', 'x', 'y'],
        },
      },
      {
        name: 'add_arrow_at',
        description: '用归一化坐标(0-1)画箭头',
        parameters: { type: 'object',
          properties: {
            from_x: { type: 'number' }, from_y: { type: 'number' },
            to_x: { type: 'number' }, to_y: { type: 'number' },
            color: { type: 'string' },
          },
          required: ['from_x', 'from_y', 'to_x', 'to_y'],
        },
      },
      {
        name: 'add_text_at',
        description: '用归一化坐标加文字标注',
        parameters: { type: 'object',
          properties: {
            text: { type: 'string' },
            x: { type: 'number' }, y: { type: 'number' },
          },
          required: ['text', 'x', 'y'],
        },
      },
      {
        name: 'request_screenshot',
        description: '让你**看到当前画板的图像**(而非数据)。调用后图像会附在你下一轮的输入中,你可以基于视觉做反馈(比 get_canvas_state 更直观)。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'apply_lineup',
        description: '把 Lineup 库中的某个 lineup 应用到画板(自动放置 token + 箭头 + 文字)。先 list_lineups 拿 id。',
        parameters: { type: 'object',
          properties: {
            lineup_id: { type: 'string', description: '来自 list_lineups 的 id(优先)' },
            name: { type: 'string', description: 'lineup 名(不知 id 时用,模糊匹配)' },
          },
        },
      },
      {
        name: 'search_lineups',
        description: '在当前地图 Lineup 库模糊搜索(name / tags / agent 名 / type)。结果区分 source(user / valoplant.gg)+ 含 YouTube 视频时间戳链接(若有)。',
        parameters: { type: 'object',
          properties: { query: { type: 'string' } },
          required: ['query'],
        },
      },
      {
        name: 'count_public_lineups',
        description: '统计公共 lineup 库(valoplant.gg 4075 条)按地图 × agent 分布。用户问「公共库多大」「Ascent 上 Sova 有几个 lineup」时调。',
        parameters: { type: 'object',
          properties: {
            map: { type: 'string', description: '可选过滤地图名(英文)' },
            agent: { type: 'string', description: '可选过滤 agent 名(国服中文)' },
          },
        },
      },
      {
        name: 'group_lineups_by',
        description: '当前地图 Lineup 按维度分组(virtual folder),返回 { folder: [lineup名...] }。维度:agent / type / site / source。灵感来自 Icarus 的 folder 概念,但不改 UI。',
        parameters: { type: 'object',
          properties: {
            dimension: { type: 'string', description: 'agent(按特工)/ type(按 smoke/flash/molly)/ site(按 A/B/Mid)/ source(用户 vs valoplant)' },
            limit_per_folder: { type: 'integer', description: '每组最多列几个 lineup 名,默认 5' },
          },
          required: ['dimension'],
        },
      },
      {
        name: 'list_strategies',
        description: '【v204 新 schema】列当前地图所有保存的 Strategy(一个 strategy 含多个 page / 多个回合的整套战术)。Strategy 是 v204 加的新概念,旧的 lineup 已自动迁移为单页 strategy。',
        parameters: { type: 'object',
          properties: {
            limit: { type: 'integer', description: '最多返回数,默认 20' },
          },
        },
      },
      {
        name: 'save_current_as_strategy',
        description: '【v204 新】把当前所有回合(state.rounds)保存为一个多页 Strategy。比 save_as_lineup 更强 — 一次性保存整套 N 回合战术,可重新打开演练。',
        parameters: { type: 'object',
          properties: {
            name: { type: 'string', description: 'Strategy 名,必填' },
            description: { type: 'string', description: '一句话说明,可空' },
            tags: { type: 'array', description: '标签数组', items: { type: 'string' } },
          },
          required: ['name'],
        },
      },
      {
        name: 'apply_strategy',
        description: '【v204 新】把 Strategy 的所有 page 应用到当前 state.rounds(替换现有回合)。先调 list_strategies 拿 id。',
        parameters: { type: 'object',
          properties: {
            strategy_id: { type: 'string', description: '来自 list_strategies 的 id' },
            name: { type: 'string', description: '不知 id 时用 name 模糊匹配' },
          },
        },
      },
      {
        name: 'delete_strategy',
        description: '【v204 新】按 id 删除一个 Strategy。',
        parameters: { type: 'object',
          properties: {
            strategy_id: { type: 'string', description: '来自 list_strategies 的 id' },
          },
          required: ['strategy_id'],
        },
      },
      {
        name: 'get_app_version',
        description: '【元工具】返回当前 app 版本号(如 v194)。用户问「现在是哪个版本」、报 bug、或对话开头要 anchor 版本时调。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'health_check_kb',
        description: '【元工具】自诊断 RAG 知识库 + 公共 Lineup 库加载状态。返回 KB chunk 数 / 公共 lineup 数 / 当前地图 lineup 数 / 加载状态,任何不对齐报警。用户报「AI 找不到资料」时先调这个排查。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'count_chunks_by_source',
        description: '【元工具】统计 KB chunk 按 source(数据源)+ tier(long/mid)+ map 分布。用户问「KB 里 strats 占多少」「Ascent 知识占多少」时调。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'search_lineup_videos',
        description: '在 4075 公共 lineup 库的 YouTube 视频标题里全文搜(用户名 / 主播名 / 教学风格)。搜「Sinatraa」「ULTIMATE」「post-plant」等关键词,返回所有匹配 lineup + YouTube 时间戳链接。',
        parameters: { type: 'object',
          properties: {
            query: { type: 'string', description: '关键词(视频标题里搜)' },
            map: { type: 'string', description: '可选过滤地图英文名(如 Ascent / Bind)' },
            limit: { type: 'integer', description: '最多返回数,默认 10' },
          },
          required: ['query'],
        },
      },
      {
        name: 'find_lineups_near',
        description: '在当前地图找投出位置(agent 站位)归一化坐标 (x, y) 附近的 lineup。用户点击地图某位置或问「这位置能投啥技能」时调。返回距离排序的 N 个 lineup。',
        parameters: { type: 'object',
          properties: {
            x: { type: 'number', description: '归一化 0-1 横坐标(agent 站位)' },
            y: { type: 'number', description: '归一化 0-1 纵坐标' },
            radius_norm: { type: 'number', description: '归一化搜索半径(默认 0.08,约画板 8%)' },
            limit: { type: 'integer', description: '最多返回数,默认 8' },
          },
          required: ['x', 'y'],
        },
      },
      {
        name: 'list_recent_chat_history',
        description: '查看最近 N 轮 AI 对话历史(user / assistant 消息)。用户问「我们刚才聊到哪」「上一句你说啥」时调,也可用于长对话保持上下文连贯。',
        parameters: { type: 'object',
          properties: {
            count: { type: 'integer', description: '最近多少条(默认 5,最大 20)' },
          },
        },
      },
      {
        name: 'toggle_snap_grid',
        description: '切换网格对齐(snap to grid)开/关。打开后 token 移动会自动吸附到 20px 网格,适合精确摆位。',
        parameters: { type: 'object',
          properties: {
            on: { type: 'boolean', description: '不传则反转,传 true/false 显式设值' },
          },
        },
      },
      {
        name: 'list_arrows',
        description: '列出当前回合画板上所有箭头(from/to 坐标 + 绑定的 token 名,若有)。用户问「我画了几条线」「这是谁射到哪」时调。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'find_nearest_token',
        description: '在当前回合找离某 callout 最近的 agent token,返回 token 名、距离、所在位置。用户问「谁离 A 包点最近」「谁离 mid 最远」时调。',
        parameters: { type: 'object',
          properties: {
            location: { type: 'string', description: 'callout 名(英 / 中)' },
            farthest: { type: 'boolean', description: 'true 则返回最远的(默认 false 最近)' },
          },
          required: ['location'],
        },
      },
      {
        name: 'add_token_outline',
        description: '给某个 agent token 加高亮描边(区别于 tint_agent 整色染色),用于突出"这局看这个人/这是 entry"。传 color="none" 移除描边。',
        parameters: { type: 'object',
          properties: {
            agent: { type: 'string', description: '国服中文名' },
            color: { type: 'string', description: '描边色:yellow / red / green / blue / purple / cyan / orange / white / none(移除)。默认 yellow。' },
            width: { type: 'integer', description: '描边粗细 1-8,默认 3' },
          },
          required: ['agent'],
        },
      },
      {
        name: 'show_hint',
        description: '在屏幕底部弹出一行 toast 提示(2-5 秒自动消失)。用于 AI 教练在不写到画板的前提下,给用户一句关键提醒(「注意守 30s」「这把开 eco」)。',
        parameters: { type: 'object',
          properties: {
            message: { type: 'string', description: '提示文字,< 60 字' },
            duration_ms: { type: 'integer', description: '显示毫秒数,默认 2500,范围 1000-8000' },
          },
          required: ['message'],
        },
      },
      {
        name: 'get_callout_distance',
        description: '计算两个 callout 之间的直线距离(像素 + 归一化)。AI 教练用来估算"从 X 到 Y 走多远"、"哪条路更近"。',
        parameters: { type: 'object',
          properties: {
            from: { type: 'string', description: '起点 callout(英 / 中)' },
            to: { type: 'string', description: '终点 callout(英 / 中)' },
          },
          required: ['from', 'to'],
        },
      },
      {
        name: 'set_focus_agent',
        description: '把某 agent token 设为聚焦(opacity 1 + glow),其他 agent token opacity 0.35。不传 agent 则取消聚焦(所有 token 恢复 opacity 1)。用于讲解"现在重点看炼狱走位"。',
        parameters: { type: 'object',
          properties: {
            agent: { type: 'string', description: '国服中文名;不传则清除聚焦' },
          },
        },
      },
      {
        name: 'stop_demo',
        description: '退出演示模式(对应 start_demo / pause_demo,这个是完全退出而不是暂停)。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'get_round_stats',
        description: '当前回合按 type 分类统计对象数(agent / arrow / text / marker / shape / route 等),返回总数 + 各类数。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'list_all_rounds',
        description: '列当前地图所有回合(idx / name / note / snapshot 对象数 / 是否 active)。AI 总览整套多回合战术结构时调。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'list_top_lineups',
        description: '列当前地图 AI 评分高的 Lineup(按 ai_score 倒序)。用户问「我哪几个 lineup 最好」「最厉害的烟点」时调。',
        parameters: { type: 'object',
          properties: {
            min_score: { type: 'integer', description: '最低分,默认 7(范围 1-10)' },
            limit: { type: 'integer', description: '返回前 N 条,默认 10' },
          },
        },
      },
      {
        name: 'suggest_agents_for_role',
        description: '推荐某 role 的国服特工名单(Duelist / Initiator / Sentinel / Controller)。配合 analyze_team_comp 知道缺什么后,用这个找补哪个特工。',
        parameters: { type: 'object',
          properties: {
            role: { type: 'string', description: 'Duelist / Initiator / Sentinel / Controller(英文,首字母大写)' },
            limit: { type: 'integer', description: '返回前 N 个,默认 5' },
          },
          required: ['role'],
        },
      },
      {
        name: 'pick_random_lineup',
        description: '当前地图随机选一个符合条件的 Lineup,可过滤最低评分和类型。让用户练不同 lineup;不直接应用,只返回 id + 信息,由 AI 决定是否调 apply_lineup_by_id。',
        parameters: { type: 'object',
          properties: {
            min_score: { type: 'integer', description: '最低 ai_score,默认 0(不限)' },
            type: { type: 'string', description: '可选过滤:smoke / flash / molly / recon / setup' },
          },
        },
      },
      {
        name: 'list_lineups_by_type',
        description: '严格按 type 列当前地图所有 Lineup(smoke / flash / molly / recon / setup),返回 id + name + agent + site + score。比 search_lineups(全文模糊)更精确,比 list_top_lineups(只按分)能按类型筛。',
        parameters: { type: 'object',
          properties: {
            type: { type: 'string', description: 'smoke / flash / molly / recon / setup(小写)' },
            limit: { type: 'integer', description: '最多返回数,默认 20' },
          },
          required: ['type'],
        },
      },
      {
        name: 'list_my_tools',
        description: '【元工具】AI 自查自己有哪些工具可用,可按关键字过滤名字 / 描述。用户问「你能干啥」「你有什么工具」「你能调什么」时调,也可在长对话中提醒自己能力。',
        parameters: { type: 'object',
          properties: {
            query: { type: 'string', description: '可选关键字(模糊匹配 name / description),不传则返回全部' },
            limit: { type: 'integer', description: '最多返回数,默认 30' },
          },
        },
      },
      {
        name: 'describe_my_capabilities',
        description: '【元工具】AI 自我画像总览:工具数 + 大类分布 + 当前模型 / provider / grounding 状态。用户问「你是谁」「你用什么模型」「你都能干啥」时一次性回答。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'clear_outlines',
        description: '清掉当前回合所有 agent token 的 outline 描边(v145 add_token_outline 的反向操作)。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'clear_focus',
        description: '取消 v148 set_focus_agent 设置的聚焦,所有 agent token 恢复 opacity 1。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'get_lineup_stats',
        description: '当前地图 Lineup 库全局统计:总数 / 各 type 分布 / 各 site 分布 / 评分情况 / 平均分。AI 教练快速摸底用户 lineup 库结构。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'list_callouts_with_position',
        description: '列当前地图所有 callout 名 + 像素坐标 + 归一化坐标。v116 list_callouts 只返名字,这个加坐标(AI 一次拿全做空间推理用)。',
        parameters: { type: 'object',
          properties: {
            limit: { type: 'integer', description: '最多返回数,默认 50' },
          },
        },
      },
      {
        name: 'get_map_summary',
        description: '当前地图全景元信息:name / 总 callout 数 / 已保存 lineup 数 / 回合数 / 当前回合 idx。AI 一次拿地图全貌做决策。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'find_overlapping_tokens',
        description: '找当前回合距离过近(< threshold,默认 30px)的 agent token 对,返回 [agent1, agent2, dist]。AI 摆完一堆后自查"是否有 token 挤在一起",可决定调 swap_token_positions / move_token 整理。',
        parameters: { type: 'object',
          properties: {
            threshold_px: { type: 'integer', description: '距离阈值像素,默认 30(token 直径约 48px)' },
          },
        },
      },
      {
        name: 'replace_token_agent',
        description: '把某 agent token 换成另一个 agent,保留原坐标 + 箭头绑定。用户问「把炼狱换成蝰蛇」时调,一次完成 delete+add+rebind 三步。',
        parameters: { type: 'object',
          properties: {
            old_agent: { type: 'string', description: '要被换掉的国服中文名,如 炼狱' },
            new_agent: { type: 'string', description: '替换为的国服中文名,如 蝰蛇' },
          },
          required: ['old_agent', 'new_agent'],
        },
      },
      {
        name: 'pulse_token',
        description: '让某 agent token 闪烁 N 次(临时高亮,不留永久 outline)。用于 AI 教练「看这个人!」短暂强调。',
        parameters: { type: 'object',
          properties: {
            agent: { type: 'string', description: '国服中文名' },
            count: { type: 'integer', description: '闪烁次数,默认 3,范围 1-8' },
            color: { type: 'string', description: '闪烁色:yellow / red / cyan / green / orange,默认 yellow' },
          },
          required: ['agent'],
        },
      },
      {
        name: 'find_arrows_through_callout',
        description: '找盘面上端点(from / to)靠近某 callout 的箭头。AI 问「哪条线进 A 大」「谁射到 mid」时调,返回箭头方向 + 端点 callout。',
        parameters: { type: 'object',
          properties: {
            callout: { type: 'string', description: 'callout 名(英 / 中)' },
            tolerance_px: { type: 'integer', description: '匹配距离阈值,默认 60px' },
          },
          required: ['callout'],
        },
      },
      {
        name: 'get_tool_schema',
        description: '【元工具】给定工具名,返回完整 JSON schema(description + parameters)。补齐 v157 list_my_tools(只返 name+短 desc)。AI 想搞清"这个工具具体怎么用"时调。',
        parameters: { type: 'object',
          properties: {
            name: { type: 'string', description: '工具名(用 list_my_tools 拿)' },
          },
          required: ['name'],
        },
      },
      {
        name: 'select_all_agents',
        description: '把当前回合所有 agent token 加入 active selection(可后续 delete_selected 删全部 / 用户手拖移动全部)。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'get_agents_in_callout',
        description: '找某 callout 半径 R px 内的所有 agent token,返回名字 + 距离列表。区别 find_nearest_token 只返最近一个,这个返范围内全部。',
        parameters: { type: 'object',
          properties: {
            callout: { type: 'string', description: 'callout 名(英 / 中)' },
            radius_px: { type: 'integer', description: '范围像素,默认 100' },
          },
          required: ['callout'],
        },
      },
      {
        name: 'add_smoke_marker',
        description: '在某 callout 画一个半透明圆模拟烟雾(默认灰色半径 50px,带白色边框)。比 add_circle 更直接,AI 直接说「打到 A 大画个烟」。',
        parameters: { type: 'object',
          properties: {
            callout: { type: 'string', description: 'callout 名(英 / 中)' },
            color: { type: 'string', description: '烟色:gray / white / black / red(粉烟) / blue / purple,默认 gray' },
            radius_px: { type: 'integer', description: '烟半径像素,默认 50,范围 20-150' },
          },
          required: ['callout'],
        },
      },
      {
        name: 'add_flash_marker',
        description: '在某 callout 画一个亮色闪光标记(半径较小,白黄渐变,边缘虚线)。配合 add_smoke_marker 形成 smoke/flash 一对快速标注。',
        parameters: { type: 'object',
          properties: {
            callout: { type: 'string', description: 'callout 名(英 / 中)' },
            color: { type: 'string', description: '闪光色:yellow(默认)/ white / cyan / orange' },
            radius_px: { type: 'integer', description: '闪光半径,默认 28,范围 15-80' },
          },
          required: ['callout'],
        },
      },
      {
        name: 'add_molly_marker',
        description: '在某 callout 画橙红色火分子区域(Brimstone 火分子 / Phoenix 火墙 / Killjoy 火螺)。补齐 smoke / flash / molly Valorant 三大投掷物可视化。',
        parameters: { type: 'object',
          properties: {
            callout: { type: 'string', description: 'callout 名(英 / 中)' },
            radius_px: { type: 'integer', description: '火域半径像素,默认 40,范围 20-120' },
          },
          required: ['callout'],
        },
      },
      {
        name: 'clear_utility_markers',
        description: '清除盘面所有 utility marker(smoke / flash / molly),可选过滤类型。配合 add_smoke_marker / add_flash_marker / add_molly_marker 的反向操作。',
        parameters: { type: 'object',
          properties: {
            type: { type: 'string', description: '可选过滤:smoke / flash / molly,不传则清全部三种' },
          },
        },
      },
      {
        name: 'add_warning_zone',
        description: '在某 callout 画红色警告圈(虚线 + 半透明红填充),可选 ⚠ 文字。AI 教练标"小心架枪 / 陷阱 / 视野盲区 / 监听点"。',
        parameters: { type: 'object',
          properties: {
            callout: { type: 'string', description: 'callout 名(英 / 中)' },
            message: { type: 'string', description: '可选警告文字,< 30 字。会自动加 ⚠ 前缀' },
            radius_px: { type: 'integer', description: '警告圈半径,默认 60,范围 30-200' },
          },
          required: ['callout'],
        },
      },
      {
        name: 'add_view_cone',
        description: '从某 agent token 中心画扇形视野(讲解"这人架某方向")。direction 可以是 callout 名(自动算朝向)或角度(0-360,0=右,90=下顺时针)。',
        parameters: { type: 'object',
          properties: {
            agent: { type: 'string', description: '国服中文名' },
            direction: { type: 'string', description: 'callout 名 或 角度数字(0-360)' },
            angle_deg: { type: 'integer', description: '视野角度宽,默认 90,范围 10-180' },
            distance_px: { type: 'integer', description: '视野距离像素,默认 200,范围 50-600' },
            color: { type: 'string', description: 'yellow(默认)/ cyan / green / red' },
          },
          required: ['agent', 'direction'],
        },
      },
      {
        name: 'clear_view_cones',
        description: '清掉当前回合所有 add_view_cone 创建的视野锥扇形。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'clear_warning_zones',
        description: '清掉当前回合所有 v177 add_warning_zone 创建的警告圈 + ⚠ 文字标签。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'add_wall',
        description: '在两个 callout 间画粗虚线表示 wall(蝰蛇毒幕 / Phoenix 火墙 / Sage 冰墙 / 永猎双子的毒墙)。与 add_arrow 区别:无箭头,代表几何边界。',
        parameters: { type: 'object',
          properties: {
            from: { type: 'string', description: '起点 callout' },
            to: { type: 'string', description: '终点 callout' },
            color: { type: 'string', description: '墙色:green(蝰蛇毒,默认)/ orange(火) / cyan(冰) / purple / red' },
            width: { type: 'integer', description: '墙厚度,默认 12,范围 4-30' },
          },
          required: ['from', 'to'],
        },
      },
      {
        name: 'clear_walls',
        description: '清掉当前回合所有 v181 add_wall 创建的墙(preset="wall")。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'clear_all_overlays',
        description: '一键清所有 visual overlay(outline / focus / smoke / flash / molly / view_cone / warning_zone / wall)。AI 想"重置盘面只留 token + arrow"时一键调,取代逐个调 6 个 clear_* 工具。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'list_lineups',
        description: '列当前地图所有 Lineup(用户保存过的战术),含 id/name/agent/site/type/ai_score。用户问「我的 lineup 库」时调。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'rate_lineup',
        description: '给一个 Lineup 打 AI 评分(1-10 分)+ 简短评语。用户问「评价我的 lineup」/「我的烟点哪个好」时调。',
        parameters: { type: 'object',
          properties: {
            lineup_id: { type: 'string', description: '来自 list_lineups 的 id' },
            score: { type: 'integer', description: '1-10 整数分' },
            reasoning: { type: 'string', description: '一句话评语(< 100 字)' },
          },
          required: ['lineup_id', 'score'],
        },
      },
      {
        name: 'save_as_lineup',
        description: '把当前画板所有 token / 箭头 / 文字保存为可复用的 Lineup,自动加入 Lineup 库供用户后续点开。',
        parameters: { type: 'object',
          properties: {
            name: { type: 'string', description: 'Lineup 名,必填' },
            type: { type: 'string', description: 'smoke/flash/molly/recon/setup,可选' },
            site: { type: 'string', description: 'A/B/C/Mid,可选' },
            difficulty: { type: 'integer', description: '1-5 星难度,可选' },
            description: { type: 'string', description: '一句话描述,可选' },
            tags: { type: 'string', description: '逗号分隔 tag,可选' },
          },
          required: ['name'],
        },
      },
      {
        name: 'list_templates',
        description: '列 20 个预设战术(verified=true 是整理好的经典套路)。用户问「有没有现成战术 / 经典套路」时优先调。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'find_templates_by_map',
        description: '按地图过滤 templates(map 留空 = 当前地图),返回该地图所有 verified 战术。',
        parameters: { type: 'object',
          properties: { map: { type: 'string', description: '地图英文名,留空 = 当前地图' } },
        },
      },
      {
        name: 'apply_template',
        description: '一键应用预设战术(自动切地图 + 摆特工 + 技能)。会清空当前回合画板。',
        parameters: { type: 'object',
          properties: { template_index: { type: 'integer', description: '从 list_templates() 返回的 index' } },
          required: ['template_index'],
        },
      },
      {
        name: 'set_grounding',
        description: 'Gemini 专属:开关 Google Search Grounding(联网搜索)。开启时下一轮回答可联网,但与工具不能同时启用。',
        parameters: { type: 'object',
          properties: { on: { type: 'boolean' } },
          required: ['on'],
        },
      },
      {
        name: 'search_knowledge',
        description: '主动搜本地 100 条战术知识库(Fuse.js fuzzy search)。当默认注入的 top-3 不够时,AI 自己用不同关键词搜更多。',
        parameters: { type: 'object',
          properties: {
            query: { type: 'string', description: '搜索词,如 "Bind A retake" / "钻石提升" / "1v3 残局"' },
            limit: { type: 'integer', description: '最多返回几条,默认 5' },
          },
          required: ['query'],
        },
      },
      {
        name: 'get_canvas_state',
        description: '查询当前画板详细状态:地图 / 所有回合 / 当前回合内每个 token 的 callout 位置。决策 / 反馈前先调。',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'clear_canvas',
        description: '清空画板所有 token(危险:用户没明确说就不要调)',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'toggle_callouts',
        description: '显隐地图 callout 文字标签(地图区域名)。隐藏让画板更干净。',
        parameters: { type: 'object',
          properties: { visible: { type: 'boolean' } },
          required: ['visible'],
        },
      },
      {
        name: 'undo_last',
        description: '撤销最后一步操作(等价于按 ⌘Z 一次)',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'redo_last',
        description: '重做刚撤销的操作(等价于按 ⌘⇧Z)',
        parameters: { type: 'object', properties: {} },
      },
    ],
  }];
}

function modelSupportsTools(model) {
  return /^gemini-2\./.test(model) || /^gemini-1\.5/.test(model);
}

// v105: 加 agent 后自动检查阵容,toast 提示缺哪类(纯本地,无 AI 调用)
let _autoTeamHintTimer = null;
let _autoTeamHintLastSig = '';
function scheduleAutoTeamHint() {
  if (_autoTeamHintTimer) clearTimeout(_autoTeamHintTimer);
  _autoTeamHintTimer = setTimeout(() => {
    _autoTeamHintTimer = null;
    autoTeamHintCheck();
  }, 800);
}
function autoTeamHintCheck() {
  if (!canvas || !state.agents) return;
  const counts = { Duelist: 0, Initiator: 0, Sentinel: 0, Controller: 0 };
  const agentTokens = canvas.getObjects().filter(o => o.data?.type === 'agent');
  agentTokens.forEach(o => {
    const a = state.agents.find(x => x.uuid === o.data.agentId);
    if (!a) return;
    const r = roleOf(a);
    if (counts[r] != null) counts[r]++;
  });
  const total = agentTokens.length;
  if (total < 3) return;  // 太少不提示
  // 唯一签名:避免同一阵容多次提示
  const sig = `${total}-${counts.Duelist}-${counts.Initiator}-${counts.Sentinel}-${counts.Controller}`;
  if (sig === _autoTeamHintLastSig) return;
  _autoTeamHintLastSig = sig;

  const missing = ['Duelist', 'Initiator', 'Sentinel', 'Controller'].filter(r => counts[r] === 0);
  const labelZh = { Duelist: '决斗位', Initiator: '先锋位', Sentinel: '哨位', Controller: '控场位' };
  if (total >= 5 && !missing.length) {
    showToast(`阵容平衡（决斗 ${counts.Duelist}/先锋 ${counts.Initiator}/哨位 ${counts.Sentinel}/控场 ${counts.Controller}）`);
  } else if (total >= 5 && missing.length) {
    showToast(`阵容缺 ${missing.map(r => labelZh[r]).join('/')}`);
  } else if (total === 4 && missing.length === 1) {
    showToast(`还差 1 个，推荐 ${labelZh[missing[0]]}`);
  }
}

// v101: 按特工中文名找画板上的 token(找最近添加的)
function findAgentTokenByName(name) {
  if (!canvas || !state.agents) return null;
  const target = (name || '').trim();
  const agent = state.agents.find(a => nameOf(a) === target || a.displayName === target);
  if (!agent) return null;
  const tokens = canvas.getObjects().filter(o => o.data && o.data.type === 'agent' && o.data.agentId === agent.uuid);
  return tokens.length ? tokens[tokens.length - 1] : null;
}

// v101: token 移动 → 重画所有绑定的箭头
function updateBoundArrows(movedToken) {
  if (!movedToken || !movedToken.data || movedToken.data.type !== 'agent') return;
  const tokUid = movedToken.data.uid;
  if (!tokUid) return;
  const arrows = canvas.getObjects().filter(o => {
    if (!o.data || o.data.type !== 'arrow') return false;
    return o.data.fromAgentUid === tokUid || o.data.toAgentUid === tokUid;
  });
  arrows.forEach(arrow => {
    const data = arrow.data;
    const fromTok = data.fromAgentUid ? canvas.getObjects().find(o => o.data?.uid === data.fromAgentUid) : null;
    const toTok = data.toAgentUid ? canvas.getObjects().find(o => o.data?.uid === data.toAgentUid) : null;
    // 当前箭头端点 — 没绑 token 的端点用 arrow 自身坐标(需要计算 Group 内部 line 端点全局位置)
    // 简化:重画时,不绑的端点保留 arrow.data.fixedX/Y(初次保存)
    if (!data.fixedFromX) {
      const center = arrow.getCenterPoint();
      data.fixedFromX = data.fixedFromX ?? center.x;
      data.fixedFromY = data.fixedFromY ?? center.y;
    }
    const fx = fromTok ? fromTok.left : (data.fixedFromX || arrow.left);
    const fy = fromTok ? fromTok.top : (data.fixedFromY || arrow.top);
    const tx = toTok ? toTok.left : (data.fixedToX || arrow.left + arrow.width);
    const ty = toTok ? toTok.top : (data.fixedToY || arrow.top + arrow.height);
    const color = data.color || '#a78bfa';
    const wasActive = canvas.getActiveObject() === arrow;
    canvas.remove(arrow);
    let newArrow;
    if (data.curved) {
      newArrow = addCurvedArrowAt(fx, fy, tx, ty, color, data.curvature);
    } else {
      newArrow = addArrowAt(fx, fy, tx, ty, color);
    }
    if (newArrow) {
      // 拷贝绑定信息
      newArrow.data = { ...data };
      if (wasActive) canvas.setActiveObject(newArrow);
    }
  });
  if (arrows.length) canvas.requestRenderAll();
}

// v99: 淡入动画(scale 0.1 → 1 + opacity 0 → 1)
function fadeInObject(obj, duration) {
  if (!obj || !canvas) return;
  const targetScaleX = obj.scaleX || 1;
  const targetScaleY = obj.scaleY || 1;
  // 动画没放完就切回合、存档、记撤销的话,存的也得是放完之后的样子;不然存进去的是一个看不见的小点
  const own = obj.toObject;
  obj.toObject = function (...a) { return Object.assign(own.apply(this, a), { scaleX: targetScaleX, scaleY: targetScaleY, opacity: 1 }); };
  obj.set({ scaleX: 0.1, scaleY: 0.1, opacity: 0 });
  canvas.requestRenderAll();
  const dur = duration || 280;
  const render = canvas.requestRenderAll.bind(canvas);
  obj.animate('scaleX', targetScaleX, { duration: dur, onChange: render, easing: fabric.util.ease.easeOutBack });
  obj.animate('scaleY', targetScaleY, { duration: dur, onChange: render, easing: fabric.util.ease.easeOutBack });
  obj.animate('opacity', 1, { duration: dur, onChange: render, onComplete: () => { delete obj.toObject; } });
}

// v98: 在指定坐标附近找空位,避免 token 重叠(圆形错开)
function spreadOffsetNear(x, y, radius) {
  if (!canvas) return { x, y };
  const r = radius || 42;
  const nearby = canvas.getObjects().filter(o => {
    if (!o.data) return false;
    if (['callout','trail','align-guide','arrow','text'].includes(o.data.type)) return false;
    const dx = (o.left || 0) - x, dy = (o.top || 0) - y;
    return Math.hypot(dx, dy) < r;
  });
  if (!nearby.length) return { x, y };
  // 圆形错开:0/60/120/180/240/300 度 (6 个槽位)
  const n = nearby.length;
  const angle = ((n - 1) * Math.PI * 2 / 6) + Math.PI * 1.5;  // 从顶部开始
  const offset = r * 0.85;
  return {
    x: x + Math.cos(angle) * offset,
    y: y + Math.sin(angle) * offset,
  };
}

// v92: 归一化 (0-1) → canvas 像素坐标(基于背景图实际区域,而非整 canvas)
function normalizedToCanvas(nx, ny) {
  if (!canvas || !canvas.backgroundImage) return { x: (nx || 0) * 800, y: (ny || 0) * 450 };
  const bgImg = canvas.backgroundImage;
  const scale = bgImg.scaleX;
  const imgW = bgImg.width * scale;
  const imgH = bgImg.height * scale;
  const cw = canvas.getWidth(), ch = canvas.getHeight();
  const offsetX = cw / 2 - imgW / 2;
  const offsetY = ch / 2 - imgH / 2;
  return {
    x: offsetX + Math.max(0, Math.min(1, nx)) * imgW,
    y: offsetY + Math.max(0, Math.min(1, ny)) * imgH,
  };
}

// v104: 把当前战术构建成 Markdown 报告
function buildTacticMarkdown(opts) {
  const ctx = buildCanvasContext();
  const title = (opts.title || `${ctx.mapName} 战术`).trim();
  const time = new Date().toLocaleString('zh-CN');
  const provider = getCurrentProvider();
  const model = getProviderModel(provider);
  const lines = [];
  lines.push(`# ${title}`);
  lines.push('');
  lines.push(`> 生成时间：${time} · 地图：**${ctx.mapName}** · AI:${PROVIDER_LABELS[provider]} (${model})`);
  lines.push('');
  // 阵容
  const agentTokens = canvas ? canvas.getObjects().filter(o => o.data?.type === 'agent') : [];
  if (agentTokens.length) {
    const agentNames = [...new Set(agentTokens.map(o => {
      const a = state.agents.find(x => x.uuid === o.data.agentId);
      return a ? nameOf(a) : null;
    }).filter(Boolean))];
    lines.push(`## 阵容（${agentTokens.length} 特工）`);
    lines.push('');
    lines.push(agentNames.map(n => `- ${n}`).join('\n'));
    // role 分布
    const counts = { Duelist: 0, Initiator: 0, Sentinel: 0, Controller: 0 };
    agentTokens.forEach(o => {
      const a = state.agents.find(x => x.uuid === o.data.agentId);
      if (!a) return;
      const r = roleOf(a);
      if (counts[r] != null) counts[r]++;
    });
    lines.push('');
    lines.push(`- **角色分布**:决斗 ${counts.Duelist} · 先锋 ${counts.Initiator} · 哨位 ${counts.Sentinel} · 控场 ${counts.Controller}`);
    lines.push('');
  }
  // 回合
  const rounds = state.rounds || [];
  if (rounds.length) {
    lines.push(`## 回合（${rounds.length} 步）`);
    lines.push('');
    rounds.forEach((r, i) => {
      const marker = i === state.currentRoundIndex ? ' ← 当前' : '';
      lines.push(`${i + 1}. **${r.name || `第 ${i+1} 步`}**${marker}`);
    });
    lines.push('');
  }
  // 当前回合内对象
  if (canvas) {
    const objs = canvas.getObjects().filter(o => o.data && !['callout','trail','align-guide'].includes(o.data.type));
    if (objs.length) {
      lines.push(`## 当前回合画板（${objs.length} 对象）`);
      lines.push('');
      lines.push('| # | 类型 | 内容 | 位置 |');
      lines.push('|---|---|---|---|');
      objs.forEach((o, i) => {
        const d = o.data;
        const loc = nearestCallout(o.left, o.top) || '?';
        if (d.type === 'agent') {
          const a = state.agents.find(x => x.uuid === d.agentId);
          lines.push(`| ${i+1} | 特工 | ${a ? nameOf(a) : '?'} | ${loc} |`);
        } else if (d.type === 'ability') {
          const a = state.agents.find(x => x.uuid === d.agentId);
          const ab = a && a.abilities && a.abilities.find(b => b.slot === d.abilitySlot);
          lines.push(`| ${i+1} | 技能 | ${a ? nameOf(a) : '?'}: ${ab ? nameOf(ab) : '?'} | ${loc} |`);
        } else if (d.type === 'arrow') {
          lines.push(`| ${i+1} | ${d.curved ? '曲线' : ''}箭头 | — | ${loc} |`);
        } else if (d.type === 'text') {
          const text = (o._objects && o._objects[0]?.text) || o.text || '';
          lines.push(`| ${i+1} | 文字 | ${text.slice(0, 30)} | ${loc} |`);
        } else if (d.type === 'marker') {
          lines.push(`| ${i+1} | 标记 | ${d.markerLabel || ''} | ${loc} |`);
        }
      });
      lines.push('');
    }
  }
  // 截图
  if (opts.includeScreenshot !== false && canvas) {
    try {
      const dataUrl = canvas.toDataURL({ format: 'jpeg', quality: 0.85, multiplier: 1 });
      lines.push('## 战术截图');
      lines.push('');
      lines.push(`![${title}](${dataUrl})`);
      lines.push('');
    } catch {}
  }
  // 用户偏好
  const userPrefs = (localStorage.getItem('valoplant_user_prefs') || '').trim();
  if (userPrefs) {
    lines.push('## 用户偏好（战术定制依据）');
    lines.push('');
    lines.push('```');
    lines.push(userPrefs);
    lines.push('```');
    lines.push('');
  }
  lines.push('---');
  lines.push(`> 由 [Valoplant 战术板](${APP_URL}) 生成`);
  return lines.join('\n');
}

// v92: AI screenshot — 待注入到下一轮 user message 的 image part
let _pendingScreenshot = null;

// v92: 颜色名 → hex
function colorNameToHex(name) {
  const map = { red: '#ef4444', green: '#10b981', blue: '#3b82f6', yellow: '#fbbf24', purple: '#a78bfa', orange: '#fb923c', pink: '#ec4899', cyan: '#22d3ee' };
  if (!name) return null;
  const k = name.toLowerCase();
  return map[k] || (name.startsWith('#') ? name : null);
}

// v91: 反向定位 — 像素坐标 → 最近的 callout 名(用于 get_canvas_state)
function nearestCallout(x, y) {
  if (!state.currentMap || !state.currentMap.callouts || !canvas || !canvas.backgroundImage) return null;
  const bgImg = canvas.backgroundImage;
  const cw = canvas.getWidth(), ch = canvas.getHeight();
  const scale = bgImg.scaleX;
  const imgW = bgImg.width * scale;
  const imgH = bgImg.height * scale;
  const offsetX = cw / 2 - imgW / 2;
  const offsetY = ch / 2 - imgH / 2;
  const map = state.currentMap;
  let bestDist = Infinity, best = null;
  for (const c of map.callouts) {
    if (!c.regionName || !c.location) continue;
    const [nx, ny] = calloutNorm(map, c);
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) continue;
    const cx = offsetX + nx * imgW;
    const cy = offsetY + ny * imgH;
    const d = Math.hypot(x - cx, y - cy);
    if (d < bestDist) { bestDist = d; best = c.regionName; }
  }
  return best;
}

// Callout 名 → canvas 像素坐标(模糊匹配 + 中文别名)
function resolveCalloutLocation(name) {
  if (!state.currentMap || !state.currentMap.callouts || !canvas || !canvas.backgroundImage) return null;
  const input = (name || '').toLowerCase().trim();
  if (!input) return null;
  const aliases = {
    // 通用方位
    'a 短': 'a short', 'a短': 'a short', 'a 长': 'a long', 'a长': 'a long',
    'b 短': 'b short', 'b短': 'b short', 'b 长': 'b long', 'b长': 'b long',
    'c 短': 'c short', 'c短': 'c short', 'c 长': 'c long', 'c长': 'c long',
    'a 主': 'a main', 'a主': 'a main', 'b 主': 'b main', 'b主': 'b main',
    'a 包点': 'a site', 'a包点': 'a site', 'b 包点': 'b site', 'b包点': 'b site',
    'c 包点': 'c site', 'c包点': 'c site',
    '中场': 'mid', '中': 'mid', '中路': 'mid', '中间': 'mid', '中央': 'mid',
    '二楼': 'heaven', '高地': 'heaven', '一楼': 'hell', '低地': 'hell',
    '默认': 'default', '默认点': 'default', '默认位': 'default',
    '后场': 'back site', '后排': 'back site', '后点': 'back site',
    '入口': 'entrance', '出生': 'spawn', '出生点': 'spawn', '大厅': 'lobby',
    // 关键 callout(Bind / Haven / Split / Ascent / Icebox / Breeze / Fracture / Pearl)
    '水烟管': 'hookah', 'hookah': 'hookah',
    '澡堂': 'showers', 'showers': 'showers',
    '车库': 'garage', 'garage': 'garage',
    '鸟巢': 'nest', 'nest': 'nest',
    '猫道': 'catwalk', 'catwalk': 'catwalk',
    '屏幕': 'screens', 'screens': 'screens', '屏幕区': 'screens',
    '窗户': 'window', '窗': 'window', '门': 'doors', '双门': 'doors',
    '管道': 'pipes', '集装箱': 'container', '货柜': 'container',
    '电梯': 'elevator', '楼梯': 'stairs',
    'ct 通道': 'ct', 'ct通道': 'ct', 'ct 走廊': 'ct',
    'b 链': 'b link', 'b链': 'b link', 'b 链接': 'b link',
    'mid courtyard': 'mid courtyard', '中场广场': 'mid courtyard', '中庭': 'mid courtyard',
    'art': 'art', '艺术区': 'art',
    'pit': 'pit', '坑': 'pit',
    'tree': 'tree', '树': 'tree',
    'kitchen': 'kitchen', '厨房': 'kitchen',
    'yellow': 'yellow', '黄区': 'yellow', '黄色': 'yellow',
    'green': 'green', '绿区': 'green', '绿色': 'green',
    'market': 'market', '市场': 'market',
    'tower': 'tower', '塔': 'tower', '塔楼': 'tower',
    'generator': 'generator', '发电机': 'generator',
    'wine': 'wine',
    'connector': 'connector', '连接': 'connector', 'link': 'link', '连廊': 'link',
    'box': 'box', '箱子': 'box', '木箱': 'box',
    'cubby': 'cubby', '阴位': 'cubby', '小角': 'cubby',
    'ramp': 'ramp', '斜坡': 'ramp', 'ramps': 'ramps',
    'tube': 'tube', '管子': 'tube',
    'orbit': 'orbit', '轨道': 'orbit',
    'mail': 'mail', '邮件': 'mail',
    'vent': 'vent', '通风': 'vent', '下水道': 'vent',
    'tunnel': 'tunnel', '隧道': 'tunnel',
    'rope': 'rope', '绳索': 'rope', '绳子': 'rope',
    'dish': 'dish',
    'arcade': 'arcade',
    'plaza': 'plaza', '广场': 'plaza',
    'flowers': 'flowers', '花': 'flowers',
    'hall': 'hall', '长廊': 'hall',
  };
  const normalized = aliases[input] || input;
  const callouts = state.currentMap.callouts.filter(c => c.regionName && c.location);
  // 1. exact match (case-insensitive)
  let match = callouts.find(c => c.regionName.toLowerCase() === normalized);
  // 2. 子串匹配 — 至少 3 字符,避免单字符 fallback 误匹配
  if (!match && normalized.length >= 3) {
    match = callouts.find(c => {
      const r = c.regionName.toLowerCase();
      return r.length >= 3 && (r.includes(normalized) || normalized.includes(r));
    });
  }
  // 3. super region 匹配 — 双方都至少 3 字符
  if (!match && normalized.length >= 3) {
    match = callouts.find(c => {
      const sr = (c.superRegionName || '').toLowerCase();
      return sr.length >= 3 && (sr.includes(normalized) || normalized.includes(sr));
    });
  }
  // 4. combined "super + region" — 例如 "a short" 匹配 super=A region=Short
  if (!match && normalized.length >= 3) {
    match = callouts.find(c => {
      const sr = (c.superRegionName || '').toLowerCase();
      const r = c.regionName.toLowerCase();
      const combined = (sr + ' ' + r).trim();
      return combined === normalized || combined.replace(/\s+/g, '') === normalized.replace(/\s+/g, '');
    });
  }
  if (!match) return null;
  const map = state.currentMap;
  const bgImg = canvas.backgroundImage;
  const cw = canvas.getWidth(), ch = canvas.getHeight();
  const scale = bgImg.scaleX;
  const imgW = bgImg.width * scale;
  const imgH = bgImg.height * scale;
  const offsetX = cw / 2 - imgW / 2;
  const offsetY = ch / 2 - imgH / 2;
  const [nx, ny] = calloutNorm(map, match);
  return {
    x: offsetX + nx * imgW,
    y: offsetY + ny * imgH,
    name: match.regionName,
  };
}

// v97: 曲线箭头(fabric.Path Q 二次贝塞尔) — v106 style/width
function addCurvedArrowAt(x1, y1, x2, y2, color, curvature, style, width) {
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 4) return null;
  const k = Math.max(0, Math.min(1, curvature ?? 0.3));
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const nx = -dy / len, ny = dx / len;
  const offset = len * k * 0.5;
  const cx = mx + nx * offset, cy = my + ny * offset;
  const pathStr = `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`;
  const opt = arrowStrokeOpts(style, width);
  const path = new fabric.Path(pathStr, {
    stroke: color, fill: '', selectable: true, ...opt,
  });
  const tdx = x2 - cx, tdy = y2 - cy;
  const tangentLen = Math.hypot(tdx, tdy) || 1;
  const ux = tdx / tangentLen, uy = tdy / tangentLen;
  const arrowLen = 18, halfAng = Math.PI / 6;
  const cos = Math.cos(halfAng), sin = Math.sin(halfAng);
  const h1x = x2 - arrowLen * (ux * cos - uy * sin);
  const h1y = y2 - arrowLen * (uy * cos + ux * sin);
  const h2x = x2 - arrowLen * (ux * cos + uy * sin);
  const h2y = y2 - arrowLen * (uy * cos - ux * sin);
  const headOpt = { stroke: color, strokeWidth: opt.strokeWidth };
  const head1 = new fabric.Line([x2, y2, h1x, h1y], headOpt);
  const head2 = new fabric.Line([x2, y2, h2x, h2y], headOpt);
  const group = new fabric.Group([path, head1, head2], { data: { type: 'arrow', curved: true, style, width } });
  canvas.add(group);
  fadeInObject(group);  // v99
  return group;
}

// v106: 解析 style/width → fabric stroke params
function arrowStrokeOpts(style, width) {
  const w = ({ thin: 2, normal: 3, thick: 5 })[(width || 'normal').toLowerCase()] || 3;
  let dash = null;
  switch ((style || 'solid').toLowerCase()) {
    case 'dashed': dash = [10, 6]; break;
    case 'dotted': dash = [2, 5]; break;
  }
  return { strokeWidth: w, strokeDashArray: dash };
}

// 简易箭头(fabric Group)
function addArrowAt(x1, y1, x2, y2, color, style, width) {
  const dx = x2 - x1, dy = y2 - y1;
  const angle = Math.atan2(dy, dx);
  const len = Math.hypot(dx, dy);
  if (len < 4) return null;
  const arrowLen = 18, arrowAngle = Math.PI / 6;
  const opt = arrowStrokeOpts(style, width);
  const lineOpt = { stroke: color, ...opt };
  const headOpt = { stroke: color, strokeWidth: opt.strokeWidth };  // head 不要 dash
  const line = new fabric.Line([x1, y1, x2, y2], lineOpt);
  const head1 = new fabric.Line([x2, y2,
    x2 - arrowLen * Math.cos(angle - arrowAngle),
    y2 - arrowLen * Math.sin(angle - arrowAngle)], headOpt);
  const head2 = new fabric.Line([x2, y2,
    x2 - arrowLen * Math.cos(angle + arrowAngle),
    y2 - arrowLen * Math.sin(angle + arrowAngle)], headOpt);
  const group = new fabric.Group([line, head1, head2], { data: { type: 'arrow', style, width } });
  canvas.add(group);
  fadeInObject(group);  // v99
  return group;
}

// v108: 圆 / 矩形 区域
function addCircleAt(x, y, radius, color, fill) {
  const c = new fabric.Circle({
    left: x, top: y, originX: 'center', originY: 'center',
    radius: radius || 50,
    stroke: color, strokeWidth: 2,
    fill: fill ? color + '33' : 'transparent',  // 33 = 20% opacity
    data: { type: 'circle' },
  });
  canvas.add(c);
  fadeInObject(c);
  return c;
}
function addRectAt(x, y, width, height, color, fill) {
  const r = new fabric.Rect({
    left: x, top: y, originX: 'center', originY: 'center',
    width: width || 80, height: height || 50,
    stroke: color, strokeWidth: 2,
    fill: fill ? color + '33' : 'transparent',
    data: { type: 'rect' },
  });
  canvas.add(r);
  fadeInObject(r);
  return r;
}

function addTextAt(text, x, y, color = '#e5e7eb') {
  const t = new fabric.IText(text, {
    left: x, top: y,
    originX: 'center', originY: 'center',
    fontSize: 18, fontWeight: '700', fontFamily: 'sans-serif',
    fill: color,
    stroke: '#0a0e14', strokeWidth: 3, paintFirst: 'stroke',
    data: { type: 'text' },
  });
  canvas.add(t);
  fadeInObject(t);  // v99
  return t;
}

// 工具执行器
// v92: AI-saved lineup(无 prompt 版本,复用 saveSelectedAsLineup 后半段逻辑)
function _saveLineupFromObjects(objs, opts) {
  const trimmed = (opts.name || '').trim() || `AI 战术 ${new Date().toLocaleString()}`;
  const lu_type = (opts.type || '').toLowerCase() || 'setup';
  const lu_site = (opts.site || '').toUpperCase();
  const lu_diff = Math.min(5, Math.max(1, parseInt(opts.difficulty, 10) || 3));
  const lu_desc = opts.description || '';
  const lu_tags = (opts.tags || '').split(/[,，]/).map(t => t.trim()).filter(Boolean).slice(0, 8);

  const serialized = objs.map(o => {
    const json = o.toObject(['data']);
    if (json.data) json.data = { ...json.data, uid: newUid() };
    return json;
  });
  const agentObj = objs.find(o => o.data && o.data.type === 'agent');
  const agentInfo = agentObj ? {
    id: agentObj.data.agentId,
    name: agentObj.data.agentName,
    role: agentObj.data.role || 'Unknown',
  } : null;
  const abilityObj = objs.find(o => o.data && o.data.type === 'ability');
  const abilityInfo = abilityObj ? {
    agentId: abilityObj.data.agentId,
    slot: abilityObj.data.abilitySlot,
    name: abilityObj.data.abilityName,
  } : null;
  const standPos = agentObj ? { x: agentObj.left, y: agentObj.top } : null;
  const landPos = abilityObj ? { x: abilityObj.left, y: abilityObj.top } : null;
  if (standPos && landPos) {
    const rc = (agentInfo && (typeof ROLE_COLORS !== 'undefined' && ROLE_COLORS[agentInfo.role] || {}).color) || '#a78bfa';
    serialized.unshift({
      type: 'line',
      x1: standPos.x, y1: standPos.y, x2: landPos.x, y2: landPos.y,
      left: Math.min(standPos.x, landPos.x), top: Math.min(standPos.y, landPos.y),
      stroke: rc, strokeWidth: 2.5, strokeDashArray: [6, 4],
      strokeLineCap: 'round', fill: '',
      data: { type: 'arrow', uid: newUid(), isAimLine: true },
    });
  }
  const lineup = {
    id: newUid(),
    name: trimmed,
    agent: agentInfo, ability: abilityInfo,
    standPos, landPos,
    objects: serialized,
    objectCount: serialized.length,
    canvasW: canvas.getWidth(), canvasH: canvas.getHeight(),
    savedAt: Date.now(),
    type: lu_type, site: lu_site, difficulty: lu_diff,
    description: lu_desc, videoUrl: '', tags: lu_tags,
    aiCreated: true,
  };
  const all = getCurrentMapLineups();
  all.unshift(lineup);
  saveLineupForCurrentMap(all);
  if (typeof refreshLineupList === 'function') refreshLineupList();
  showToast(`AI 存了一条 Lineup:「${trimmed}」`);
  return { name: trimmed, objectCount: serialized.length };
}

async function executeAiTool(name, args) {
  args = args || {};
  await boardSettled();   // 上一步可能刚切了回合:等它滑完,这一步才不会摆到半路上
  try {
    switch (name) {
      case 'set_map': {
        const target = (args.map || '').toLowerCase();
        const m = state.maps.find(x => !x.isCustom && (
          x.displayName.toLowerCase() === target ||
          x.displayName.toLowerCase().includes(target) ||
          target.includes(x.displayName.toLowerCase())
        ));
        if (!m) return { ok: false, error: `Map "${args.map}" not found. Available: ${state.maps.filter(m=>!m.isCustom).map(m=>m.displayName).join(', ')}` };
        loadMap(m.uuid);
        // 等地图图片回来再交回去:不等的话,接下来几步往上摆的东西会在图回来时被一起清掉
        await boardSettled();
        return { ok: true, message: `地图切到 ${m.displayName}` };
      }
      case 'list_maps': {
        if (!state.maps) return { ok: false, error: '地图未加载' };
        const list = state.maps.filter(m => !m.isCustom).map(m => ({
          en: m.displayName,
          zh: nameOf(m) !== m.displayName ? nameOf(m) : null,
        }));
        return { ok: true, count: list.length, maps: list, message: `${list.length} 张地图可选` };
      }
      case 'list_agents_on_canvas': {
        if (!canvas) return { ok: false, error: 'No canvas' };
        const agents = [];
        canvas.getObjects().forEach(o => {
          if (!o.data || o.data.type !== 'agent') return;
          const a = state.agents.find(x => x.uuid === o.data.agentId);
          if (!a) return;
          const loc = nearestCallout(o.left, o.top);
          agents.push({
            name: nameOf(a),
            role: roleOf(a),
            location: loc,
            num: o.data.num,
          });
        });
        const labelZh = { Duelist: '决斗', Initiator: '先锋', Sentinel: '哨位', Controller: '控场' };
        const summary = agents.map(a => `${a.name}(${labelZh[a.role] || '?'})→${a.location || '?'}`).join(' / ');
        return { ok: true, count: agents.length, agents, summary, message: agents.length ? summary : '画板上无特工' };
      }
      case 'list_callouts': {
        if (!state.currentMap || !state.currentMap.callouts) return { ok: false, error: '当前未选地图' };
        const list = [...new Set(state.currentMap.callouts.filter(c => c.regionName).map(c => c.regionName))];
        return { ok: true, message: `${state.currentMapName} 共 ${list.length} 个 callout`, callouts: list };
      }
      case 'add_agent': {
        const target = args.agent || '';
        const agent = state.agents.find(a => nameOf(a) === target || a.displayName === target);
        if (!agent) return { ok: false, error: `Agent "${args.agent}" 不在白名单。用国服中文名,例: 捷风 / 炼狱 / 零` };
        const loc = resolveCalloutLocation(args.location);
        if (!loc) return { ok: false, error: `Location "${args.location}" 在 ${state.currentMapName} 找不到。先调 list_callouts 查可用 callout。` };
        const p = spreadOffsetNear(loc.x, loc.y);  // v98: 错开避免重叠
        addAgentToken(agent, p.x, p.y);
        return { ok: true, message: `添加 ${nameOf(agent)} → ${loc.name}` };
      }
      case 'add_arrow': {
        const from = resolveCalloutLocation(args.from_location);
        const to = resolveCalloutLocation(args.to_location);
        if (!from) return { ok: false, error: `from_location "${args.from_location}" not found` };
        if (!to) return { ok: false, error: `to_location "${args.to_location}" not found` };
        const colorMap = { red: '#ef4444', green: '#10b981', blue: '#3b82f6', yellow: '#fbbf24', purple: '#a78bfa', orange: '#fb923c' };
        const color = colorMap[(args.color || '').toLowerCase()] || (args.color && args.color.startsWith('#') ? args.color : '#a78bfa');
        // v101: 绑 token uid
        const fromTok = args.from_agent ? findAgentTokenByName(args.from_agent) : null;
        const toTok = args.to_agent ? findAgentTokenByName(args.to_agent) : null;
        const fx = fromTok ? fromTok.left : from.x;
        const fy = fromTok ? fromTok.top  : from.y;
        const tx = toTok ? toTok.left : to.x;
        const ty = toTok ? toTok.top  : to.y;
        const arrow = addArrowAt(fx, fy, tx, ty, color, args.style, args.width);
        if (arrow) {
          arrow.data.color = color;
          if (fromTok) arrow.data.fromAgentUid = fromTok.data.uid;
          if (toTok) arrow.data.toAgentUid = toTok.data.uid;
        }
        const styleMsg = (args.style && args.style !== 'solid') ? ` [${args.style}]` : '';
        return { ok: true, message: `箭头 ${from.name} → ${to.name}${styleMsg}${fromTok || toTok ? ' (绑跟动)' : ''}` };
      }
      case 'add_text': {
        const loc = resolveCalloutLocation(args.location);
        if (!loc) return { ok: false, error: `Location "${args.location}" not found` };
        addTextAt(args.text || '?', loc.x, loc.y);
        return { ok: true, message: `文字 "${args.text}" → ${loc.name}` };
      }
      case 'zoom_to_callout': {
        const loc = resolveCalloutLocation(args.callout_name);
        if (!loc) return { ok: false, error: `Location "${args.callout_name}" not found` };
        const z = Math.max(1.2, Math.min(4, args.zoom || 2));
        if (typeof zoomAtPoint === 'function') {
          // 先 reset 再 zoom 到目标
          if (typeof resetView === 'function') {
            // 不调 resetView(它有 toast),直接 setViewportTransform
            canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
          }
          zoomAtPoint(loc.x, loc.y, z);
          return { ok: true, message: `视图缩放 ${Math.round(z * 100)}% → ${loc.name}` };
        }
        return { ok: false, error: 'zoom 不可用' };
      }
      case 'reset_zoom': {
        if (typeof resetView === 'function') {
          resetView();
          return { ok: true, message: '视图已复位' };
        }
        return { ok: false, error: 'reset 不可用' };
      }
      case 'highlight_callout': {
        const loc = resolveCalloutLocation(args.callout_name);
        if (!loc) return { ok: false, error: `Location "${args.callout_name}" not found` };
        const colorMap = { red: '#ef4444', green: '#10b981', blue: '#3b82f6', yellow: '#fbbf24', purple: '#a78bfa', orange: '#fb923c' };
        const color = colorMap[(args.color || 'yellow').toLowerCase()] || '#fbbf24';
        // 创建 2 圈做脉冲效果
        const c1 = new fabric.Circle({
          left: loc.x, top: loc.y, originX: 'center', originY: 'center',
          radius: 30, fill: color + '33', stroke: color, strokeWidth: 3,
          selectable: false, evented: false, excludeFromExport: true,
          data: { type: 'highlight-pulse' },
        });
        canvas.add(c1);
        // 脉冲:radius 30 → 60,opacity 1 → 0
        const render = canvas.requestRenderAll.bind(canvas);
        c1.animate('radius', 60, { duration: 800, onChange: render });
        c1.animate('opacity', 0, { duration: 1000, onChange: render, onComplete: () => {
          canvas.remove(c1);
          canvas.requestRenderAll();
        }});
        return { ok: true, message: `⚡ 高亮 ${loc.name}(2 秒消失)` };
      }
      case 'add_circle': {
        const loc = resolveCalloutLocation(args.location);
        if (!loc) return { ok: false, error: `Location "${args.location}" not found` };
        const colorMap = { red: '#ef4444', green: '#10b981', blue: '#3b82f6', yellow: '#fbbf24', purple: '#a78bfa', orange: '#fb923c' };
        const color = colorMap[(args.color || '').toLowerCase()] || (args.color && args.color.startsWith('#') ? args.color : '#a78bfa');
        addCircleAt(loc.x, loc.y, args.radius, color, args.fill === true);
        return { ok: true, message: `圆形 r=${args.radius || 50} → ${loc.name}${args.fill ? ' (填充)' : ''}` };
      }
      case 'add_rect': {
        const loc = resolveCalloutLocation(args.location);
        if (!loc) return { ok: false, error: `Location "${args.location}" not found` };
        const colorMap = { red: '#ef4444', green: '#10b981', blue: '#3b82f6', yellow: '#fbbf24', purple: '#a78bfa', orange: '#fb923c' };
        const color = colorMap[(args.color || '').toLowerCase()] || (args.color && args.color.startsWith('#') ? args.color : '#a78bfa');
        addRectAt(loc.x, loc.y, args.width, args.height, color, args.fill === true);
        return { ok: true, message: `矩形 ${args.width || 80}×${args.height || 50} → ${loc.name}${args.fill ? ' (填充)' : ''}` };
      }
      case 'set_layer': {
        const validTypes = ['agent','ability','weapon','marker','draw','text','trail'];
        if (!validTypes.includes(args.type)) return { ok: false, error: `type 必须是 ${validTypes.join('/')}` };
        const vis = args.visible !== false;
        if (typeof _layerVisible !== 'undefined') _layerVisible[args.type] = vis;
        if (typeof applyLayerVisibility === 'function') applyLayerVisibility(args.type, vis);
        // 同步 UI checkbox
        const cb = document.querySelector(`#layersPanel input[data-layer="${args.type}"]`);
        if (cb) cb.checked = vis;
        return { ok: true, message: `${args.type} 图层 ${vis ? '显示' : '隐藏'}` };
      }
      case 'reorder_round': {
        const a = args.from_index, b = args.to_index;
        if (!state.rounds || a < 0 || a >= state.rounds.length || b < 0 || b >= state.rounds.length) {
          return { ok: false, error: `Invalid index,共 ${state.rounds?.length} 回合` };
        }
        if (a === b) return { ok: true, message: '同位置,无需调整' };
        const tmp = state.rounds[a];
        state.rounds[a] = state.rounds[b];
        state.rounds[b] = tmp;
        // 若当前回合在被 swap 的两个之一,更新 index
        if (state.currentRoundIndex === a) state.currentRoundIndex = b;
        else if (state.currentRoundIndex === b) state.currentRoundIndex = a;
        if (typeof refreshRoundsUI === 'function') refreshRoundsUI();
        return { ok: true, message: `回合 ${a+1} ⇄ ${b+1} 交换` };
      }
      case 'delete_round': {
        const idx = args.round_index;
        if (!state.rounds || idx < 0 || idx >= state.rounds.length) return { ok: false, error: `Invalid round_index ${idx}` };
        if (state.rounds.length <= 1) return { ok: false, error: '只剩 1 个回合,不能删' };
        const removed = state.rounds.splice(idx, 1)[0];
        if (state.currentRoundIndex >= state.rounds.length) state.currentRoundIndex = state.rounds.length - 1;
        else if (state.currentRoundIndex > idx) state.currentRoundIndex--;
        if (typeof refreshRoundsUI === 'function') refreshRoundsUI();
        // 重画当前回合的 snapshot
        const cur = state.rounds[state.currentRoundIndex];
        if (cur && cur.snapshot && typeof restoreFromJSON === 'function') {
          restoreFromJSON(cur.snapshot);
        }
        return { ok: true, message: `删除回合 ${idx+1}(${removed.name || ''}),剩 ${state.rounds.length} 个` };
      }
      case 'set_token_size': {
        const s = Math.max(0.5, Math.min(2, parseFloat(args.scale) || 1));
        state.sizeMultiplier = s;
        // 重渲染所有 token(简单做法:set scale 到现有 token)
        canvas.getObjects().forEach(o => {
          if (!o.data) return;
          if (['agent','ability','marker','weapon'].includes(o.data.type)) {
            o.scaleX = o.scaleY = s;
            o.setCoords();
          }
        });
        canvas.requestRenderAll();
        // 同步 slider
        const slider = document.getElementById('sizeSlider');
        if (slider) slider.value = Math.round(s * 100);
        const val = document.getElementById('sizeValue');
        if (val) val.textContent = Math.round(s * 100) + '%';
        return { ok: true, message: `Token 尺寸 ${Math.round(s * 100)}%` };
      }
      case 'list_round_notes': {
        const rounds = (state.rounds || []).map((r, i) => ({
          index: i,
          name: r.name || `第 ${i+1} 步`,
          note: r.note || '',
          has_note: !!r.note,
          is_current: i === state.currentRoundIndex,
        }));
        const missing = rounds.filter(r => !r.has_note).length;
        return { ok: true, count: rounds.length, rounds, missing_notes: missing, message: `${rounds.length} 回合,${missing} 个无解说` };
      }
      case 'set_round_note': {
        const idx = (typeof args.round_index === 'number') ? args.round_index : (state.currentRoundIndex || 0);
        if (!state.rounds || idx < 0 || idx >= state.rounds.length) {
          return { ok: false, error: `Invalid round_index ${idx},共 ${state.rounds?.length || 0} 回合` };
        }
        const note = (args.note || '').trim();
        state.rounds[idx].note = note;
        if (typeof refreshRoundsUI === 'function') refreshRoundsUI();
        return { ok: true, message: `回合 ${idx+1} 备注:${note.slice(0, 40)}${note.length > 40 ? '…' : ''}` };
      }
      case 'new_round': {
        if (typeof addRound === 'function') addRound();
        if (args.name && state.rounds && state.rounds.length) {
          const idx = state.rounds.length - 1;
          state.rounds[idx].name = args.name;
          if (typeof refreshRoundsUI === 'function') refreshRoundsUI();
        }
        return { ok: true, message: `新回合 ${args.name || `第 ${state.rounds.length} 步`}`, current_round: state.rounds.length };
      }
      case 'set_demo_speed': {
        const speedMap = { '0.5x': 3200, '1x': 1600, '1.5x': 1066, '2x': 800, '4x': 400 };
        const dur = speedMap[args.speed];
        if (!dur) return { ok: false, error: '可选: 0.5x / 1x / 1.5x / 2x / 4x' };
        const sel = document.getElementById('speedSelect');
        if (sel) {
          sel.value = String(dur);
          sel.dispatchEvent(new Event('change'));
        }
        return { ok: true, message: `演示速度 ${args.speed}` };
      }
      case 'duplicate_token': {
        const tok = findAgentTokenByName(args.agent);
        if (!tok) return { ok: false, error: `${args.agent} 不在画板上` };
        const agent = state.agents.find(a => a.uuid === tok.data.agentId);
        if (!agent) return { ok: false, error: 'agent data missing' };
        const newX = tok.left + 70;
        const newY = tok.top + 70;
        addAgentToken(agent, newX, newY);
        return { ok: true, message: `复制 ${args.agent} 到旁边` };
      }
      case 'start_demo': {
        if (typeof enterDemo === 'function') {
          enterDemo();
          return { ok: true, message: '已进入演示模式(ESC 退出)' };
        }
        return { ok: false, error: 'demo mode 不可用' };
      }
      case 'pause_demo': {
        const btn = document.getElementById('demoPlayPause');
        if (btn) { btn.click(); return { ok: true, message: '演示播放 ⇄ 暂停' }; }
        return { ok: false, error: '演示按钮未找到' };
      }
      case 'random_agent': {
        if (!state.agents || !state.agents.length) return { ok: false, error: 'agents 未加载' };
        let pool = state.agents;
        if (args.role) {
          const r = args.role.charAt(0).toUpperCase() + args.role.slice(1).toLowerCase();
          pool = pool.filter(a => roleOf(a) === r);
          if (!pool.length) return { ok: false, error: `${r} 没找到任何特工` };
        }
        const pick = pool[Math.floor(Math.random() * pool.length)];
        return {
          ok: true,
          agent: nameOf(pick),
          role: roleOf(pick),
          en: pick.displayName,
          message: `🎲 ${nameOf(pick)}(${roleOf(pick)})`,
        };
      }
      case 'play_rounds': {
        const btn = document.getElementById('playBtn');
        if (btn) {
          btn.click();
          return { ok: true, message: `开始顺序播放 ${state.rounds?.length || 0} 个回合` };
        }
        return { ok: false, error: '播放按钮未找到' };
      }
      case 'goto_round_by_name': {
        const q = (args.name || '').toLowerCase().trim();
        if (!q) return { ok: false, error: 'name required' };
        const rounds = state.rounds || [];
        let idx = rounds.findIndex(r => (r.name || '').toLowerCase() === q);
        if (idx < 0) idx = rounds.findIndex(r => (r.name || '').toLowerCase().includes(q));
        if (idx < 0) return { ok: false, error: `回合名「${args.name}」未找到。可选: ${rounds.map(r => r.name).join(' / ')}` };
        if (typeof switchRound === 'function') switchRound(idx);
        else state.currentRoundIndex = idx;
        await new Promise(r => setTimeout(r, 400));
        return { ok: true, message: `切到回合 ${idx + 1}: ${rounds[idx].name}` };
      }
      case 'goto_round': {
        const idx = args.round_index;
        if (typeof idx !== 'number' || idx < 0 || !state.rounds || idx >= state.rounds.length) {
          return { ok: false, error: `Invalid round_index ${idx}. 共 ${state.rounds?.length || 0} 个回合(0 to ${(state.rounds?.length || 1) - 1})` };
        }
        if (idx === state.currentRoundIndex) {
          return { ok: true, message: `已在回合 ${idx + 1}` };
        }
        if (typeof switchRound === 'function') {
          switchRound(idx);
        } else {
          state.currentRoundIndex = idx;
          if (typeof refreshRoundsUI === 'function') refreshRoundsUI();
        }
        await new Promise(r => setTimeout(r, 400));  // 等动画 + snapshot 加载
        return { ok: true, message: `切到回合 ${idx + 1}: ${state.rounds[idx].name || '(无名)'}` };
      }
      case 'generate_share_url': {
        if (typeof makeShareURL !== 'function') return { ok: false, error: 'share URL 不可用' };
        try {
          const url = await makeShareURL();
          const embedUrl = url + (url.includes('#') ? '&embed=1' : '#embed=1');
          const iframeHTML = `<iframe src="${embedUrl}" width="100%" height="540" style="border:1px solid #2a3448;border-radius:8px;background:#0a0e14;max-width:960px" allowfullscreen></iframe>`;
          // 同步更新地址栏
          history.replaceState(null, '', url);
          return {
            ok: true,
            message: `分享 URL 已生成(${(url.length / 1024).toFixed(1)} KB)`,
            share_url: url,
            iframe_html: iframeHTML,
            note: '数据走 URL hash(gzip+base64),iframe 加载零网络请求',
          };
        } catch (e) { return { ok: false, error: e.message }; }
      }
      case 'export_json': {
        try {
          if (typeof exportJson === 'function') {
            exportJson();
            return { ok: true, message: '已导出战术 JSON(浏览器下载)' };
          }
          return { ok: false, error: 'exportJson 未定义' };
        } catch (e) { return { ok: false, error: e.message }; }
      }
      case 'add_label_between': {
        const t1 = findAgentTokenByName(args.agent1);
        const t2 = findAgentTokenByName(args.agent2);
        if (!t1) return { ok: false, error: `agent1 "${args.agent1}" 不在画板` };
        if (!t2) return { ok: false, error: `agent2 "${args.agent2}" 不在画板` };
        const mx = (t1.left + t2.left) / 2;
        const my = (t1.top + t2.top) / 2;
        addTextAt(args.text || '?', mx, my, '#c4b5fd');
        return { ok: true, message: `标签「${args.text}」→ ${args.agent1} ↔ ${args.agent2} 中间` };
      }
      case 'export_markdown': {
        try {
          const md = buildTacticMarkdown({
            title: args.title,
            includeScreenshot: args.include_screenshot !== false,
          });
          // 下载
          const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
          const name = (args.title || `tactic-${state.currentMapName || 'map'}-${stamp}`).replace(/[\\/:*?"<>|]/g, '_');
          const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          download(url, `${name}.md`);
          setTimeout(() => URL.revokeObjectURL(url), 1500);
          return { ok: true, message: `导出 Markdown:${name}.md(${(md.length / 1024).toFixed(1)} KB)` };
        } catch (e) {
          return { ok: false, error: e.message };
        }
      }
      case 'system_status': {
        const ctx = buildCanvasContext();
        const objs = canvas ? canvas.getObjects().filter(o => o.data && !['callout','trail','align-guide'].includes(o.data.type)) : [];
        const provider = getCurrentProvider();
        const model = getProviderModel(provider);
        const hasKey = !!getProviderKey(provider);
        const kb = _knowledgeBase || [];
        const lineups = typeof getCurrentMapLineups === 'function' ? getCurrentMapLineups() : [];
        return {
          ok: true,
          canvas: {
            map: ctx.mapName,
            objects: objs.length,
            agents: objs.filter(o => o.data?.type === 'agent').length,
            abilities: objs.filter(o => o.data?.type === 'ability').length,
            arrows: objs.filter(o => o.data?.type === 'arrow').length,
            texts: objs.filter(o => o.data?.type === 'text').length,
            markers: objs.filter(o => o.data?.type === 'marker').length,
            shapes: objs.filter(o => ['circle','rect'].includes(o.data?.type)).length,
          },
          rounds: { total: (state.rounds || []).length, current: (state.currentRoundIndex || 0) + 1 },
          ai: {
            provider, model,
            has_key: hasKey,
            grounding_on: isGroundingOn(),
            user_prefs: !!(localStorage.getItem('valoplant_user_prefs') || '').trim(),
          },
          knowledge: {
            total: kb.length,
            long: kb.filter(c => c.tier === 'long').length,
            mid: kb.filter(c => c.tier === 'mid').length,
          },
          lineups: { current_map: lineups.length, with_ai_score: lineups.filter(l => typeof l.ai_score === 'number').length },
          message: `${ctx.summary} · ${provider}/${model} · KB ${kb.length} · Lineups ${lineups.length}`,
        };
      }
      case 'suggest_next_action': {
        const sug = [];
        const ctx = buildCanvasContext();
        // 1. 地图
        if (!state.currentMapId || !state.currentMap) {
          sug.push({ priority: 'high', tool: 'set_map', why: '未选地图,先 set_map(...)' });
        }
        // 2. 阵容
        const agentTokens = canvas ? canvas.getObjects().filter(o => o.data?.type === 'agent') : [];
        if (agentTokens.length === 0 && state.currentMapId) {
          sug.push({ priority: 'high', tool: 'add_agent', why: '画板空,从 add_agent 开始摆特工' });
        }
        if (agentTokens.length > 0 && agentTokens.length < 5) {
          sug.push({ priority: 'mid', tool: 'add_agent', why: `已有 ${agentTokens.length}/5 特工,还差 ${5 - agentTokens.length} 个` });
        }
        // 3. 角色平衡
        const counts = { Duelist: 0, Initiator: 0, Sentinel: 0, Controller: 0 };
        agentTokens.forEach(o => {
          const a = state.agents.find(x => x.uuid === o.data.agentId);
          if (a) { const r = roleOf(a); if (counts[r] != null) counts[r]++; }
        });
        const missing = ['Duelist','Initiator','Sentinel','Controller'].filter(r => counts[r] === 0);
        const labelZh = { Duelist: '决斗', Initiator: '先锋', Sentinel: '哨位', Controller: '控场' };
        if (agentTokens.length >= 4 && missing.length) {
          sug.push({ priority: 'mid', tool: 'analyze_team_comp / add_agent', why: `阵容缺 ${missing.map(r => labelZh[r]).join('/')}` });
        }
        // 4. 箭头
        const arrows = canvas ? canvas.getObjects().filter(o => o.data?.type === 'arrow').length : 0;
        if (agentTokens.length >= 3 && arrows === 0) {
          sug.push({ priority: 'low', tool: 'add_arrow / add_curved_arrow', why: '有特工但没箭头,画进攻路径' });
        }
        // 5. 多回合
        if ((state.rounds || []).length === 1 && agentTokens.length >= 4) {
          sug.push({ priority: 'low', tool: 'new_round + copy_round', why: '只有 1 回合,完整战术建议加 post-plant 和 retake' });
        }
        // 6. 解说 note
        const curRound = state.rounds?.[state.currentRoundIndex || 0];
        if (curRound && !curRound.note && agentTokens.length >= 4) {
          sug.push({ priority: 'low', tool: 'set_round_note', why: '当前回合无解说,加 note 演示时屏幕显示' });
        }
        return {
          ok: true,
          map: ctx.mapName,
          agents_count: agentTokens.length,
          arrows_count: arrows,
          rounds_count: (state.rounds || []).length,
          suggestions: sug,
          message: sug.length ? `${sug.length} 条建议` : '✓ 画板状态完整',
        };
      }
      case 'analyze_team_comp': {
        if (!canvas) return { ok: false, error: 'No canvas' };
        const counts = { Duelist: 0, Initiator: 0, Sentinel: 0, Controller: 0, Unknown: 0 };
        const agents = [];
        canvas.getObjects().forEach(o => {
          if (!o.data || o.data.type !== 'agent') return;
          const a = state.agents.find(x => x.uuid === o.data.agentId);
          if (!a) return;
          const role = roleOf(a) || 'Unknown';
          counts[role] = (counts[role] || 0) + 1;
          agents.push({ name: nameOf(a), role });
        });
        const total = agents.length;
        const missing = ['Duelist', 'Initiator', 'Sentinel', 'Controller'].filter(r => counts[r] === 0);
        const summary = `总 ${total} 特工 · 决斗 ${counts.Duelist} / 先锋 ${counts.Initiator} / 哨位 ${counts.Sentinel} / 控场 ${counts.Controller}`;
        const labelZh = { Duelist: '决斗位', Initiator: '先锋位', Sentinel: '哨位', Controller: '控场位' };
        let advice = '';
        if (total === 0) advice = '画板空,先 add_agent';
        else if (total < 5) advice = `阵容只有 ${total}/5,${missing.length ? '缺:' + missing.map(r => labelZh[r]).join('/') : ''}`;
        else if (missing.length) advice = `5 个齐了但缺 ${missing.map(r => labelZh[r]).join('/')},建议把多余的特工换一个`;
        else if (counts.Controller === 0) advice = '0 控场太极端,建议加一个炼狱/幽影/蝰蛇/星礈';
        else advice = '阵容平衡,4 大类齐全';
        return { ok: true, summary, counts, agents, missing, advice, message: summary + ' · ' + advice };
      }
      case 'add_ability': {
        const target = args.agent || '';
        const agent = state.agents.find(a => nameOf(a) === target || a.displayName === target);
        if (!agent) return { ok: false, error: `Agent "${args.agent}" 不在白名单` };
        const abQ = (args.ability || '').toLowerCase();
        const ab = (agent.abilities || []).find(b =>
          b.slot && b.slot.toLowerCase() === abQ ||
          nameOf(b).toLowerCase() === abQ ||
          (b.displayName || '').toLowerCase() === abQ ||
          (b.slot || '').toLowerCase().includes(abQ) ||
          nameOf(b).toLowerCase().includes(abQ)
        );
        if (!ab) {
          const list = (agent.abilities || []).map(b => `${b.slot}=${nameOf(b)}`).join(' / ');
          return { ok: false, error: `${nameOf(agent)} 没有技能 "${args.ability}"。可选: ${list}` };
        }
        const loc = resolveCalloutLocation(args.location);
        if (!loc) return { ok: false, error: `Location "${args.location}" not found` };
        const p = spreadOffsetNear(loc.x, loc.y, 50);  // v98 错开
        addAbilityToken(agent, ab, p.x, p.y);
        return { ok: true, message: `${nameOf(agent)} 的 ${nameOf(ab)}(${ab.slot}) → ${loc.name}` };
      }
      case 'add_player_route': {
        const wp = args.waypoints || [];
        if (wp.length < 2) return { ok: false, error: 'waypoints 至少需要 2 个 callout' };
        const colorMap = { red: '#ef4444', green: '#10b981', blue: '#3b82f6', yellow: '#fbbf24', purple: '#a78bfa', orange: '#fb923c' };
        const color = colorMap[(args.color || '').toLowerCase()] || (args.color && args.color.startsWith('#') ? args.color : '#a78bfa');
        const fromTok = args.agent ? findAgentTokenByName(args.agent) : null;
        const resolved = wp.map(name => resolveCalloutLocation(name));
        const failed = wp.filter((_, i) => !resolved[i]);
        if (failed.length) return { ok: false, error: `Callout 未找到: ${failed.join(', ')}` };
        const drawn = [];
        for (let i = 0; i < resolved.length - 1; i++) {
          const a = resolved[i], b = resolved[i + 1];
          const arrow = addCurvedArrowAt(a.x, a.y, b.x, b.y, color, 0.2, args.style, 'normal');
          if (arrow && i === 0 && fromTok) {
            arrow.data.fromAgentUid = fromTok.data.uid;
            arrow.data.color = color;
          }
          drawn.push(`${a.name}→${b.name}`);
        }
        return { ok: true, message: `${args.agent || '路径'}: ${drawn.join(' → ')}` };
      }
      case 'add_curved_arrow': {
        const from = resolveCalloutLocation(args.from_location);
        const to = resolveCalloutLocation(args.to_location);
        if (!from) return { ok: false, error: `from_location "${args.from_location}" not found` };
        if (!to) return { ok: false, error: `to_location "${args.to_location}" not found` };
        const colorMap = { red: '#ef4444', green: '#10b981', blue: '#3b82f6', yellow: '#fbbf24', purple: '#a78bfa', orange: '#fb923c' };
        const color = colorMap[(args.color || '').toLowerCase()] || (args.color && args.color.startsWith('#') ? args.color : '#a78bfa');
        const fromTok = args.from_agent ? findAgentTokenByName(args.from_agent) : null;
        const toTok = args.to_agent ? findAgentTokenByName(args.to_agent) : null;
        const fx = fromTok ? fromTok.left : from.x;
        const fy = fromTok ? fromTok.top  : from.y;
        const tx = toTok ? toTok.left : to.x;
        const ty = toTok ? toTok.top  : to.y;
        const arrow = addCurvedArrowAt(fx, fy, tx, ty, color, args.curvature, args.style, args.width);
        if (arrow) {
          arrow.data.color = color;
          arrow.data.curvature = args.curvature ?? 0.3;
          if (fromTok) arrow.data.fromAgentUid = fromTok.data.uid;
          if (toTok) arrow.data.toAgentUid = toTok.data.uid;
        }
        const styleMsg = (args.style && args.style !== 'solid') ? ` [${args.style}]` : '';
        return { ok: true, message: `曲线箭头 ${from.name} → ${to.name}(弧 ${(args.curvature ?? 0.3).toFixed(2)})${styleMsg}${fromTok || toTok ? ' (绑跟动)' : ''}` };
      }
      case 'copy_round': {
        if (!state.rounds || !state.rounds.length) return { ok: false, error: 'No rounds' };
        // 先 commit 当前 round
        if (typeof commitCurrentRound === 'function') commitCurrentRound();
        const cur = state.rounds[state.currentRoundIndex || 0];
        const snapshot = cur && cur.snapshot ? JSON.parse(JSON.stringify(cur.snapshot)) : null;
        // 新回合 = 复制 snapshot
        const newRound = {
          id: newUid(),
          name: args.name || `第 ${state.rounds.length + 1} 步`,
          snapshot,
          thumbnail: null,
        };
        state.rounds.push(newRound);
        state.currentRoundIndex = state.rounds.length - 1;
        if (typeof refreshRoundsUI === 'function') refreshRoundsUI();
        // 重渲染 snapshot 到 canvas
        if (snapshot && typeof animateToSnapshot === 'function') {
          await animateToSnapshot(snapshot).catch(() => {});
        }
        return { ok: true, message: `复制到新回合「${newRound.name}」(${(snapshot?.objects || []).length} 对象)` };
      }
      case 'create_smoke_lineup': {
        const target = args.agent || '';
        const agent = state.agents.find(a => nameOf(a) === target || a.displayName === target);
        if (!agent) return { ok: false, error: `Agent "${args.agent}" 不在白名单` };
        const stand = resolveCalloutLocation(args.stand_location);
        const smoke = resolveCalloutLocation(args.smoke_location);
        if (!stand) return { ok: false, error: `stand_location "${args.stand_location}" not found` };
        if (!smoke) return { ok: false, error: `smoke_location "${args.smoke_location}" not found` };
        // 找特工的「烟」技能(关键词匹配 smoke/cloud/orb)
        const smokeAbility = (agent.abilities || []).find(b => {
          const n = (nameOf(b) + ' ' + (b.displayName || '')).toLowerCase();
          return /smoke|cloud|orb|cover|screen|cage|tide|fog|veil|mist/.test(n);
        }) || (agent.abilities || []).find(b => b.slot === 'Ability2');
        if (!smokeAbility) return { ok: false, error: `${nameOf(agent)} 没找到烟雾技能` };
        // 摆 agent
        addAgentToken(agent, stand.x, stand.y);
        // 摆烟雾
        setTimeout(() => addAbilityToken(agent, smokeAbility, smoke.x, smoke.y), 100);
        // 紫色虚线辅助
        setTimeout(() => {
          const line = new fabric.Line([stand.x, stand.y, smoke.x, smoke.y], {
            stroke: '#a78bfa', strokeWidth: 2.5,
            strokeDashArray: [6, 4], strokeLineCap: 'round',
            data: { type: 'arrow', isAimLine: true },
          });
          canvas.add(line);
          if (typeof fadeInObject === 'function') fadeInObject(line);
        }, 200);
        return { ok: true, message: `Lineup: ${nameOf(agent)} 站 ${stand.name} → ${nameOf(smokeAbility)} 落点 ${smoke.name}` };
      }
      case 'batch_add_agents': {
        const team = args.team || [];
        if (!Array.isArray(team) || !team.length) return { ok: false, error: 'team 数组为空' };
        const ok = [], fail = [];
        for (const item of team) {
          const agent = state.agents.find(a => nameOf(a) === item.agent || a.displayName === item.agent);
          if (!agent) { fail.push(`${item.agent}(白名单外)`); continue; }
          const loc = resolveCalloutLocation(item.location);
          if (!loc) { fail.push(`${item.agent}@${item.location}(callout 未找到)`); continue; }
          const p = spreadOffsetNear(loc.x, loc.y);
          addAgentToken(agent, p.x, p.y);
          ok.push(`${nameOf(agent)}→${loc.name}`);
        }
        const msg = `批量 ${ok.length} 成功${fail.length ? ' / ' + fail.length + ' 失败' : ''}`;
        return { ok: ok.length > 0, message: msg, succeeded: ok, failed: fail };
      }
      case 'add_marker': {
        const m = MARKERS.find(x => x.key === args.marker_type || x.label === args.marker_type);
        if (!m) return { ok: false, error: `marker_type "${args.marker_type}" 不存在。可选: ${MARKERS.map(x => `${x.key}(${x.label})`).join(', ')}` };
        const loc = resolveCalloutLocation(args.location);
        if (!loc) return { ok: false, error: `Location "${args.location}" not found` };
        const p = spreadOffsetNear(loc.x, loc.y, 36);  // v98 错开
        addMarkerToken(m, p.x, p.y);
        return { ok: true, message: `${m.label}标记 → ${loc.name}` };
      }
      case 'swap_token_positions': {
        const t1 = findAgentTokenByName(args.agent1);
        const t2 = findAgentTokenByName(args.agent2);
        if (!t1) return { ok: false, error: `${args.agent1} 不在画板上` };
        if (!t2) return { ok: false, error: `${args.agent2} 不在画板上` };
        const x1 = t1.left, y1 = t1.top;
        const x2 = t2.left, y2 = t2.top;
        t1.set({ left: x2, top: y2 });
        t2.set({ left: x1, top: y1 });
        t1.setCoords();
        t2.setCoords();
        canvas.requestRenderAll();
        // 触发绑 token 的箭头跟动
        if (typeof updateBoundArrows === 'function') {
          updateBoundArrows(t1);
          updateBoundArrows(t2);
        }
        return { ok: true, message: `${args.agent1} ⇄ ${args.agent2} 位置交换` };
      }
      case 'move_token': {
        const tok = findAgentTokenByName(args.agent);
        if (!tok) return { ok: false, error: `${args.agent} 不在画板上` };
        const loc = resolveCalloutLocation(args.location);
        if (!loc) return { ok: false, error: `Location "${args.location}" not found` };
        const p = spreadOffsetNear(loc.x, loc.y);
        tok.set({ left: p.x, top: p.y });
        tok.setCoords();
        canvas.requestRenderAll();
        // 触发箭头跟动
        if (typeof updateBoundArrows === 'function') updateBoundArrows(tok);
        return { ok: true, message: `移动 ${args.agent} → ${loc.name}` };
      }
      case 'set_token_label': {
        const tok = findAgentTokenByName(args.agent);
        if (!tok) return { ok: false, error: `${args.agent} 不在画板上` };
        if (!tok.data) tok.data = {};
        const label = (args.label || '').trim();
        tok.data.label = label;
        if (typeof removeObjectLabel === 'function') removeObjectLabel(tok);
        if (label && typeof createObjectLabel === 'function') createObjectLabel(tok);
        canvas.requestRenderAll();
        return { ok: true, message: label ? `${args.agent} → 标签「${label}」` : `${args.agent} 标签清除` };
      }
      case 'tint_agent': {
        const target = args.agent || '';
        const agent = state.agents.find(a => nameOf(a) === target || a.displayName === target);
        if (!agent) return { ok: false, error: `Agent "${args.agent}" 不在白名单` };
        // 找 canvas 上该特工的 token(可能多个,染最后一个)
        const tokens = canvas.getObjects().filter(o => o.data && o.data.type === 'agent' && o.data.agentId === agent.uuid);
        if (!tokens.length) return { ok: false, error: `${nameOf(agent)} 不在画板上` };
        const tok = tokens[tokens.length - 1];
        canvas.setActiveObject(tok);
        const hex = args.color === '' ? null : (colorNameToHex(args.color) || args.color);
        tintActiveObject(hex);
        canvas.discardActiveObject();
        return { ok: true, message: hex ? `${nameOf(agent)} 染${args.color}色` : `${nameOf(agent)} 清色` };
      }
      case 'select_agent': {
        const tok = findAgentTokenByName(args.agent);
        if (!tok) return { ok: false, error: `${args.agent} 不在画板上` };
        canvas.setActiveObject(tok);
        canvas.requestRenderAll();
        return { ok: true, message: `选中 ${args.agent}` };
      }
      case 'rename_round': {
        const idx = args.round_index;
        if (!state.rounds || idx < 0 || idx >= state.rounds.length) {
          return { ok: false, error: `Invalid round_index ${idx}` };
        }
        const old = state.rounds[idx].name;
        state.rounds[idx].name = (args.name || '').trim() || old;
        if (typeof refreshRoundsUI === 'function') refreshRoundsUI();
        return { ok: true, message: `回合 ${idx+1} 改名:${old} → ${state.rounds[idx].name}` };
      }
      case 'delete_selected': {
        const active = canvas.getActiveObject();
        if (!active) return { ok: false, error: '当前无选中对象' };
        if (active.type === 'activeSelection') {
          const count = active._objects.length;
          active._objects.slice().forEach(o => canvas.remove(o));
          canvas.discardActiveObject();
          canvas.requestRenderAll();
          return { ok: true, message: `删除 ${count} 个选中对象` };
        }
        canvas.remove(active);
        canvas.discardActiveObject();
        return { ok: true, message: '已删除选中对象' };
      }
      case 'clear_arrows': {
        let n = 0;
        canvas.getObjects().slice().forEach(o => {
          if (o.data && o.data.type === 'arrow') { canvas.remove(o); n++; }
        });
        canvas.requestRenderAll();
        return { ok: true, message: `清除 ${n} 个箭头` };
      }
      case 'clear_agents': {
        let n = 0;
        canvas.getObjects().slice().forEach(o => {
          if (o.data && (o.data.type === 'agent' || o.data.type === 'ability')) { canvas.remove(o); n++; }
        });
        canvas.requestRenderAll();
        return { ok: true, message: `清除 ${n} 个 token` };
      }
      case 'add_agent_at': {
        const target = args.agent || '';
        const agent = state.agents.find(a => nameOf(a) === target || a.displayName === target);
        if (!agent) return { ok: false, error: `Agent "${args.agent}" 不在白名单` };
        const p = normalizedToCanvas(args.x, args.y);
        addAgentToken(agent, p.x, p.y);
        return { ok: true, message: `添加 ${nameOf(agent)} → (${args.x.toFixed(2)}, ${args.y.toFixed(2)})` };
      }
      case 'add_arrow_at': {
        const f = normalizedToCanvas(args.from_x, args.from_y);
        const t = normalizedToCanvas(args.to_x, args.to_y);
        const color = colorNameToHex(args.color) || '#a78bfa';
        addArrowAt(f.x, f.y, t.x, t.y, color);
        return { ok: true, message: `箭头 (${args.from_x.toFixed(2)},${args.from_y.toFixed(2)}) → (${args.to_x.toFixed(2)},${args.to_y.toFixed(2)})` };
      }
      case 'add_text_at': {
        const p = normalizedToCanvas(args.x, args.y);
        addTextAt(args.text || '?', p.x, p.y);
        return { ok: true, message: `文字 "${args.text}" → (${args.x.toFixed(2)},${args.y.toFixed(2)})` };
      }
      case 'request_screenshot': {
        try {
          const dataUrl = canvas.toDataURL({ format: 'jpeg', quality: 0.7, multiplier: 0.6 });
          _pendingScreenshot = dataUrl.split(',')[1];
          return { ok: true, message: '已截图,图像将附在下一轮输入。你可以基于图像视觉分析战术布局。' };
        } catch (e) {
          return { ok: false, error: 'Screenshot failed: ' + e.message };
        }
      }
      case 'apply_lineup': {
        if (typeof getCurrentMapLineups !== 'function' || typeof applyLineup !== 'function') return { ok: false, error: 'lineup module unavailable' };
        const all = getCurrentMapLineups();
        if (!all.length) return { ok: false, error: '当前地图无 Lineup' };
        let lu = null;
        if (args.lineup_id) lu = all.find(x => x.id === args.lineup_id);
        if (!lu && args.name) {
          const q = args.name.toLowerCase();
          lu = all.find(x => (x.name || '').toLowerCase() === q)
            || all.find(x => (x.name || '').toLowerCase().includes(q))
            || all.find(x => q.includes((x.name || '').toLowerCase()));
        }
        if (!lu) return { ok: false, error: `Lineup 未找到。先调 list_lineups 看可用 lineup` };
        applyLineup(lu);
        return { ok: true, message: `应用 Lineup「${lu.name}」(${lu.objectCount || lu.objects?.length || 0} 对象)` };
      }
      case 'get_app_version': {
        const ver = typeof getAppVersion === 'function' ? getAppVersion() : '';
        return {
          ok: true,
          version: ver || 'unknown',
          ua: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 100) : '',
          message: ver ? `当前版本 ${ver}` : '版本未知(getAppVersion 未就绪)',
        };
      }
      case 'find_lineups_near': {
        const all = typeof getCurrentMapLineups === 'function' ? getCurrentMapLineups() : [];
        if (!all.length) return { ok: true, count: 0, message: '当前地图无 lineup' };
        const cx = Math.max(0, Math.min(1, Number(args.x)));
        const cy = Math.max(0, Math.min(1, Number(args.y)));
        const r = Math.max(0.01, Math.min(0.5, Number(args.radius_norm) || 0.08));
        const limit = Math.max(1, Math.min(30, Number(args.limit) || 8));
        const hits = [];
        for (const lu of all) {
          const p = lu.agent_position_norm;
          if (!p || typeof p.x !== 'number') continue;
          const d = Math.hypot(p.x - cx, p.y - cy);
          if (d <= r) hits.push({ lu, d });
        }
        hits.sort((a, b) => a.d - b.d);
        return {
          ok: true,
          query_xy: { x: cx, y: cy },
          radius_norm: r,
          count: hits.length,
          results: hits.slice(0, limit).map(({ lu, d }) => ({
            id: lu.id,
            name: lu.name,
            agent: lu.agent?.name,
            type: lu.type,
            site: lu.site,
            distance_norm: +d.toFixed(3),
            video_url: lu.video?.youtube_id
              ? `https://youtu.be/${lu.video.youtube_id}${lu.video.timestamp_sec ? '?t=' + lu.video.timestamp_sec : ''}`
              : null,
          })),
          message: hits.length
            ? `在 (${cx.toFixed(2)}, ${cy.toFixed(2)}) 半径 ${r} 内找到 ${hits.length} 条 lineup`
            : `(${cx.toFixed(2)}, ${cy.toFixed(2)}) 附近无 lineup`,
        };
      }
      case 'search_lineup_videos': {
        if (!_publicLineupsByMap) {
          if (typeof loadPublicLineupSeed === 'function') loadPublicLineupSeed();
          return { ok: false, error: '公共 lineup 库还在加载,稍后重调' };
        }
        const q = String(args.query || '').toLowerCase().trim();
        if (!q) return { ok: false, error: 'query 必填' };
        const mapFilter = (args.map || '').toLowerCase().trim();
        const limit = Math.max(1, Math.min(30, Number(args.limit) || 10));
        const all = Object.entries(_publicLineupsByMap).flatMap(([m, lus]) =>
          lus.map(lu => ({ ...lu, _mapKey: m }))
        );
        const filtered = all.filter(lu => {
          if (mapFilter && (lu._mapKey || '').toLowerCase() !== mapFilter) return false;
          const title = (lu.video?.title || '').toLowerCase();
          return title.includes(q);
        });
        return {
          ok: true,
          query: args.query,
          map_filter: args.map || null,
          count: filtered.length,
          results: filtered.slice(0, limit).map(lu => ({
            id: lu.id,
            name: lu.name,
            agent: lu.agent?.name,
            map: lu._mapKey,
            site: lu.site,
            type: lu.type,
            video_title: lu.video?.title,
            video_url: lu.video?.youtube_id
              ? `https://youtu.be/${lu.video.youtube_id}${lu.video.timestamp_sec ? '?t=' + lu.video.timestamp_sec : ''}`
              : null,
          })),
          message: `「${args.query}」在视频标题里匹配 ${filtered.length} 个 lineup`,
        };
      }
      case 'count_chunks_by_source': {
        const kb = (typeof _knowledgeBase !== 'undefined' && Array.isArray(_knowledgeBase)) ? _knowledgeBase : [];
        if (!kb.length) return { ok: false, error: 'KB 未加载' };
        const bySource = {}, byTier = {}, byMap = {};
        for (const c of kb) {
          const s = c.source || 'hand-written';
          bySource[s] = (bySource[s] || 0) + 1;
          const t = c.tier || 'unknown';
          byTier[t] = (byTier[t] || 0) + 1;
          const m = (c.map || '').toLowerCase() || '(无 map)';
          byMap[m] = (byMap[m] || 0) + 1;
        }
        return {
          ok: true,
          total: kb.length,
          by_source: bySource,
          by_tier: byTier,
          by_map: byMap,
          message: `共 ${kb.length} chunk — ${Object.entries(bySource).map(([k, v]) => `${k}:${v}`).join(' / ')}`,
        };
      }
      case 'health_check_kb': {
        const kbSize = (typeof _knowledgeBase !== 'undefined' && Array.isArray(_knowledgeBase)) ? _knowledgeBase.length : 0;
        const fuseReady = !!(typeof _knowledgeFuse !== 'undefined' && _knowledgeFuse);
        const seedReady = !!(typeof _publicLineupsByMap !== 'undefined' && _publicLineupsByMap);
        const seedMaps = seedReady ? Object.keys(_publicLineupsByMap).length : 0;
        const seedTotal = seedReady ? Object.values(_publicLineupsByMap).reduce((s, arr) => s + arr.length, 0) : 0;
        const currentMapLineups = typeof getCurrentMapLineups === 'function' ? getCurrentMapLineups().length : 0;
        // 预期值(v186 当时的 baseline,可能随后续 ship 漂移)
        const EXPECTED_KB_MIN = 400;
        const EXPECTED_SEED_MIN = 3000;
        const warnings = [];
        if (kbSize < EXPECTED_KB_MIN) warnings.push(`KB chunks ${kbSize} < 预期 ${EXPECTED_KB_MIN}(可能 knowledge.json 未加载)`);
        if (!fuseReady) warnings.push('Fuse.js RAG 索引未就绪 — 用户可能没办法搜知识库');
        if (!seedReady) warnings.push('公共 lineup 库未就绪 — _publicLineupsByMap 为 null');
        if (seedTotal < EXPECTED_SEED_MIN) warnings.push(`公共 lineup 总数 ${seedTotal} < 预期 ${EXPECTED_SEED_MIN}`);
        return {
          ok: warnings.length === 0,
          kb_chunks: kbSize,
          kb_fuse_ready: fuseReady,
          public_lineups_loaded: seedReady,
          public_lineup_maps: seedMaps,
          public_lineup_total: seedTotal,
          current_map: state.currentMapName || null,
          current_map_lineups: currentMapLineups,
          warnings,
          message: warnings.length
            ? `⚠ ${warnings.length} 项异常`
            : `✅ 全绿(KB ${kbSize} / 公共 ${seedTotal} 条 / 当前地图 ${currentMapLineups} 条)`,
        };
      }
      case 'group_lineups_by': {
        const all = typeof getCurrentMapLineups === 'function' ? getCurrentMapLineups() : [];
        if (!all.length) return { ok: true, count: 0, folders: {}, message: '当前地图无 lineup' };
        const dim = String(args.dimension || '').toLowerCase().trim();
        const limit = Math.max(1, Math.min(50, Number(args.limit_per_folder) || 5));
        // object lookup 替代 switch,避免 test.sh 的 case 误报为 AI tool
        const keyExtractors = {
          agent: (lu) => lu.agent?.name || '?',
          type: (lu) => lu.type || '?',
          site: (lu) => lu.site || '?',
          source: (lu) => lu.source || 'user',
        };
        const keyOf = keyExtractors[dim];
        if (!keyOf) {
          return { ok: false, error: `dimension 必须是 agent / type / site / source,收到「${args.dimension}」` };
        }
        const buckets = {};
        for (const lu of all) {
          const k = keyOf(lu) || '?';
          (buckets[k] || (buckets[k] = [])).push(lu);
        }
        const folders = {};
        for (const [k, arr] of Object.entries(buckets)) {
          folders[k] = {
            count: arr.length,
            samples: arr.slice(0, limit).map(lu => ({
              id: lu.id,
              name: (lu.name || '').slice(0, 50),
              video: lu.video?.youtube_id ? `https://youtu.be/${lu.video.youtube_id}` : null,
            })),
          };
        }
        const sortedKeys = Object.keys(folders).sort((a, b) => folders[b].count - folders[a].count);
        return {
          ok: true,
          dimension: dim,
          total: all.length,
          folder_count: sortedKeys.length,
          folders,
          message: `按 ${dim} 分 ${sortedKeys.length} 组,top 3:${sortedKeys.slice(0, 3).map(k => `${k}(${folders[k].count})`).join(' / ')}`,
        };
      }
      case 'list_strategies': {
        if (!state.currentMapId) return { ok: false, error: '未选地图' };
        const limit = Math.max(1, Math.min(100, Number(args.limit) || 20));
        const list = typeof getStrategiesForMap === 'function'
          ? getStrategiesForMap(state.currentMapId)
          : [];
        const out = list.slice(0, limit).map(s => ({
          id: s.id,
          name: s.name,
          page_count: (s.pages || []).length,
          first_page_objects: s.pages?.[0]?.objectCount || 0,
          created_at: s.createdAt,
          last_edited: s.lastEdited,
          metadata: s.metadata || {},
          folder_id: s.folderId || null,
        }));
        return {
          ok: true,
          map: state.currentMapName,
          count: out.length,
          total: list.length,
          strategies: out,
          message: list.length
            ? `${state.currentMapName} 共 ${list.length} 个 Strategy(显示前 ${out.length})`
            : `${state.currentMapName} 尚无 Strategy(可调 save_current_as_strategy 保存第一个)`,
        };
      }
      case 'save_current_as_strategy': {
        if (!state.currentMapId) return { ok: false, error: '未选地图' };
        const name = (args.name || '').trim();
        if (!name) return { ok: false, error: 'name 必填' };
        // 当前 round 先 snapshot 一下,确保所有改动写入
        if (typeof saveCurrentRound === 'function') {
          try { saveCurrentRound(); } catch {}
        }
        const rounds = Array.isArray(state.rounds) ? state.rounds : [];
        const pages = rounds.map((r, i) => {
          let objects = [];
          let count = 0;
          if (r.snapshot) {
            try {
              const snap = typeof r.snapshot === 'string' ? JSON.parse(r.snapshot) : r.snapshot;
              objects = (snap.objects || []).filter(o => !o.data || (o.data.type !== 'callout' && o.data.type !== 'trail'));
              count = objects.length;
            } catch {}
          } else if (i === state.currentRoundIndex && canvas) {
            objects = canvas.getObjects()
              .filter(o => !o.data || (o.data.type !== 'callout' && o.data.type !== 'trail'))
              .map(o => o.toJSON(['data']));
            count = objects.length;
          }
          return {
            id: _newPageId(),
            name: r.name || `第 ${i + 1} 页`,
            objects,
            objectCount: count,
          };
        });
        const now = new Date().toISOString();
        const strategy = {
          id: _newStrategyId(),
          name,
          mapId: state.currentMapId,
          pages,
          folderId: null,
          createdAt: now,
          lastEdited: now,
          metadata: {
            description: args.description || '',
            tags: Array.isArray(args.tags) ? args.tags : [],
            aiCreated: true,
            source: 'ai_save_current_as_strategy',
          },
        };
        const ok = upsertStrategy(strategy);
        return {
          ok,
          strategy_id: strategy.id,
          page_count: pages.length,
          total_objects: pages.reduce((s, p) => s + p.objectCount, 0),
          message: ok ? `Strategy「${name}」已保存(${pages.length} 页)` : '保存失败(可能 localStorage 满)',
        };
      }
      case 'apply_strategy': {
        if (!state.currentMapId) return { ok: false, error: '未选地图' };
        let strat = null;
        if (args.strategy_id) strat = findStrategyById(args.strategy_id);
        if (!strat && args.name) {
          const all = getStrategiesForMap(state.currentMapId);
          const q = String(args.name).toLowerCase();
          strat = all.find(s => (s.name || '').toLowerCase() === q)
               || all.find(s => (s.name || '').toLowerCase().includes(q));
        }
        if (!strat) return { ok: false, error: 'Strategy 未找到。先调 list_strategies。' };
        if (strat.mapId !== state.currentMapId) {
          return { ok: false, error: `Strategy 属于 ${strat.mapId},当前是 ${state.currentMapId};请先 set_map 切换。` };
        }
        // 把 strategy.pages 转成 state.rounds(snapshot 形式)
        const newRounds = strat.pages.map((p, i) => ({
          id: (state.rounds?.[0]?.id || 1) + i,
          name: p.name || `第 ${i + 1} 步`,
          snapshot: JSON.stringify({ version: '5.3.0', objects: p.objects || [] }),
          note: '',
        }));
        if (!newRounds.length) return { ok: false, error: 'Strategy 没有任何 page' };
        state.rounds = newRounds;
        state.currentRoundIndex = 0;
        // 渲染第一页
        if (typeof loadRoundToCanvas === 'function') {
          try { loadRoundToCanvas(0); } catch {}
        }
        if (typeof renderTimeline === 'function') {
          try { renderTimeline(); } catch {}
        }
        return {
          ok: true,
          strategy_id: strat.id,
          name: strat.name,
          page_count: newRounds.length,
          message: `Strategy「${strat.name}」已应用(${newRounds.length} 页全部加载为回合)`,
        };
      }
      case 'delete_strategy': {
        if (!args.strategy_id) return { ok: false, error: 'strategy_id 必填' };
        const before = findStrategyById(args.strategy_id);
        if (!before) return { ok: false, error: `Strategy ${args.strategy_id} 不存在` };
        const ok = deleteStrategy(args.strategy_id);
        return {
          ok,
          deleted: ok,
          message: ok ? `Strategy「${before.name}」已删除` : '删除失败',
        };
      }
      case 'count_public_lineups': {
        // 直接读 _publicLineupsByMap 全集(不限当前地图)
        if (!_publicLineupsByMap) {
          // 触发懒加载
          if (typeof loadPublicLineupSeed === 'function') loadPublicLineupSeed();
          return { ok: false, error: '公共 lineup 库还在加载中,请稍后再调一次' };
        }
        const all = Object.entries(_publicLineupsByMap).flatMap(([map, lus]) =>
          lus.map(lu => ({ ...lu, _mapKey: map }))
        );
        const mapFilter = (args.map || '').toLowerCase().trim();
        const agentFilter = (args.agent || '').trim();
        let filtered = all;
        if (mapFilter) filtered = filtered.filter(lu => (lu._mapKey || '').toLowerCase() === mapFilter);
        if (agentFilter) filtered = filtered.filter(lu => (lu.agent?.name || '') === agentFilter);
        const byMap = {}, byAgent = {};
        for (const lu of filtered) {
          const m = lu._mapKey || '?';
          const a = lu.agent?.name || '?';
          byMap[m] = (byMap[m] || 0) + 1;
          byAgent[a] = (byAgent[a] || 0) + 1;
        }
        return {
          ok: true,
          total: filtered.length,
          total_all: all.length,
          map_filter: args.map || null,
          agent_filter: args.agent || null,
          by_map: byMap,
          by_agent: byAgent,
          message: `公共库 ${all.length} 条,过滤后 ${filtered.length} 条${mapFilter ? ` (map=${mapFilter})` : ''}${agentFilter ? ` (agent=${agentFilter})` : ''}`,
        };
      }
      case 'search_lineups': {
        const all = typeof getCurrentMapLineups === 'function' ? getCurrentMapLineups() : [];
        const q = (args.query || '').toLowerCase().trim();
        if (!q) return { ok: false, error: 'query 必填' };
        const matches = all.filter(lu => {
          const hay = [
            lu.name || '',
            (lu.agent && lu.agent.name) || '',
            (lu.ability && lu.ability.name) || '',
            lu.type || '',
            lu.site || '',
            (lu.tags || []).join(' '),
            lu.description || '',
          ].join(' ').toLowerCase();
          return hay.includes(q);
        });
        // v189: 区分 source(用户库 vs valoplant 公共)
        const userMatches = matches.filter(lu => !lu.source || lu.source === 'user');
        const publicMatches = matches.filter(lu => lu.source === 'valoplant.gg');
        return {
          ok: true,
          count: matches.length,
          user_count: userMatches.length,
          public_count: publicMatches.length,
          query: args.query,
          results: matches.slice(0, 10).map(lu => ({
            id: lu.id, name: lu.name,
            agent: lu.agent?.name, type: lu.type, site: lu.site,
            ai_score: lu.ai_score,
            source: lu.source || 'user',
            video: lu.video?.youtube_id ? `https://youtu.be/${lu.video.youtube_id}${lu.video.timestamp_sec ? '?t=' + lu.video.timestamp_sec : ''}` : null,
          })),
          message: `「${args.query}」匹配 ${matches.length} 个 Lineup(${userMatches.length} 个人 / ${publicMatches.length} valoplant 公共)`,
        };
      }
      case 'list_recent_chat_history': {
        const count = Math.max(1, Math.min(20, Number(args.count) || 5));
        const all = (typeof getAiMessages === 'function') ? getAiMessages() : [];
        if (!all.length) return { ok: true, count: 0, history: [], message: '无历史对话' };
        // 排除当前正在生成的 assistant 消息(最后一条若 role=assistant 且无 text 则跳过)
        const safe = all.filter(m => m && m.role && (m.text || m.content));
        const recent = safe.slice(-count).map(m => ({
          role: m.role,
          text: String(m.text || m.content || '').slice(0, 200),
          has_tool_calls: !!(m.toolCalls && m.toolCalls.length),
          has_grounding: !!(m.grounding && m.grounding.length),
        }));
        return {
          ok: true,
          count: recent.length,
          total: safe.length,
          history: recent,
          message: `最近 ${recent.length} 条对话(共 ${safe.length} 条)`,
        };
      }
      case 'toggle_snap_grid': {
        const target = (typeof args.on === 'boolean') ? args.on : !_snapGrid;
        if (target === _snapGrid) {
          return { ok: true, snap_grid: _snapGrid, message: `网格对齐已是 ${_snapGrid ? '开' : '关'}` };
        }
        const btn = document.getElementById('gridBtn');
        if (btn) {
          btn.click();
        } else {
          // 兜底:直接改全局 + class
          _snapGrid = target;
          document.body.classList.toggle('snap-grid', _snapGrid);
        }
        return { ok: true, snap_grid: _snapGrid, message: `网格对齐已${_snapGrid ? '开启' : '关闭'}` };
      }
      case 'show_hint': {
        if (!args.message) return { ok: false, error: 'message 必填' };
        const text = String(args.message).slice(0, 60);
        const dur = Math.max(1000, Math.min(8000, Number(args.duration_ms) || 2500));
        if (typeof showToast === 'function') {
          showToast(text, dur);
        } else {
          return { ok: false, error: 'showToast 不可用' };
        }
        return { ok: true, shown: text, duration_ms: dur, message: `提示已显示 ${dur}ms` };
      }
      case 'stop_demo': {
        if (typeof exitDemo === 'function') {
          exitDemo();
          return { ok: true, message: '已退出演示模式' };
        }
        return { ok: false, error: 'exitDemo 不可用' };
      }
      case 'get_round_stats': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const objs = canvas.getObjects();
        const stats = {};
        for (const o of objs) {
          const t = (o.data && o.data.type) || o.type || 'other';
          stats[t] = (stats[t] || 0) + 1;
        }
        return {
          ok: true,
          total: objs.length,
          by_type: stats,
          message: `${objs.length} 对象(${Object.entries(stats).map(([k, v]) => `${k}:${v}`).join(' / ')})`,
        };
      }
      case 'clear_outlines': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const agents = canvas.getObjects().filter(o => o.data && o.data.type === 'agent');
        let cleared = 0;
        agents.forEach(a => {
          if (a.shadow) {
            a.set({ shadow: null });
            cleared++;
          }
        });
        if (cleared) {
          canvas.requestRenderAll();
          recordState();
        }
        return { ok: true, cleared, message: `清除 ${cleared} 个 token 的描边` };
      }
      case 'clear_all_overlays': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        let counts = { outline: 0, focus: 0, smoke: 0, flash: 0, molly: 0, view_cone: 0, warning: 0, wall: 0 };
        // outline / focus 不是 preset,而是 token 的 shadow / opacity
        const agents = canvas.getObjects().filter(o => o.data && o.data.type === 'agent');
        agents.forEach(a => {
          if (a.shadow) { counts.outline++; a.set({ shadow: null }); }
          if (a.opacity !== 1) { counts.focus++; a.set({ opacity: 1 }); }
        });
        // preset overlays
        const presetMap = {
          smoke: ['smoke'],
          flash: ['flash'],
          molly: ['molly_outer', 'molly_inner'],
          view_cone: ['view_cone'],
          warning: ['warning', 'warning_label'],
          wall: ['wall'],
        };
        const toRemove = [];
        for (const o of canvas.getObjects()) {
          if (!o.data || !o.data.preset) continue;
          for (const [k, presets] of Object.entries(presetMap)) {
            if (presets.includes(o.data.preset)) {
              counts[k]++;
              toRemove.push(o);
              break;
            }
          }
        }
        toRemove.forEach(o => canvas.remove(o));
        const totalCleared = Object.values(counts).reduce((s, n) => s + n, 0);
        if (totalCleared) {
          canvas.requestRenderAll();
          recordState();
        }
        return {
          ok: true,
          total: totalCleared,
          counts,
          message: `清除 ${totalCleared} 个 overlay(${Object.entries(counts).filter(([, v]) => v).map(([k, v]) => `${k}:${v}`).join(' / ') || '无'})`,
        };
      }
      case 'clear_walls': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const walls = canvas.getObjects().filter(o => o.data && o.data.preset === 'wall');
        walls.forEach(o => canvas.remove(o));
        if (walls.length) {
          canvas.requestRenderAll();
          recordState();
        }
        return { ok: true, cleared: walls.length, message: `清除 ${walls.length} 个 wall` };
      }
      case 'add_wall': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const a = resolveCalloutLocation(args.from);
        const b = resolveCalloutLocation(args.to);
        if (!a) return { ok: false, error: `from callout「${args.from}」未找到` };
        if (!b) return { ok: false, error: `to callout「${args.to}」未找到` };
        const colorMap = {
          green: 'rgba(74,222,128,0.7)',     // 蝰蛇毒
          orange: 'rgba(251,146,60,0.7)',    // Phoenix 火
          cyan: 'rgba(34,211,238,0.7)',      // Sage 冰
          purple: 'rgba(167,139,250,0.7)',
          red: 'rgba(248,113,113,0.7)',
        };
        const c = String(args.color || 'green').toLowerCase();
        const stroke = colorMap[c] || colorMap.green;
        const w = Math.max(4, Math.min(30, Number(args.width) || 12));
        const line = new fabric.Line([a.x, a.y, b.x, b.y], {
          stroke,
          strokeWidth: w,
          strokeDashArray: [w * 0.8, w * 0.5],
          strokeLineCap: 'round',
          selectable: true,
          data: { type: 'circle', uid: newUid(), preset: 'wall', wall_color: c, from: args.from, to: args.to },
        });
        canvas.add(line);
        // 放在 token 下方,callout 上方
        canvas.sendToBack(line);
        if (canvas.backgroundImage) canvas.sendToBack(canvas.backgroundImage);
        canvas.requestRenderAll();
        recordState();
        const length = Math.round(Math.hypot(b.x - a.x, b.y - a.y));
        return {
          ok: true,
          from: args.from,
          to: args.to,
          color: c,
          width: w,
          length_px: length,
          message: `${args.from} → ${args.to} 画 ${c} wall(粗 ${w}px / 长 ${length}px)`,
        };
      }
      case 'clear_warning_zones': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const targets = canvas.getObjects().filter(o =>
          o.data && (o.data.preset === 'warning' || o.data.preset === 'warning_label')
        );
        targets.forEach(o => canvas.remove(o));
        if (targets.length) {
          canvas.requestRenderAll();
          recordState();
        }
        return { ok: true, cleared: targets.length, message: `清除 ${targets.length} 个警告圈 + 文字` };
      }
      case 'clear_view_cones': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const cones = canvas.getObjects().filter(o =>
          o.data && o.data.preset === 'view_cone'
        );
        cones.forEach(o => canvas.remove(o));
        if (cones.length) {
          canvas.requestRenderAll();
          recordState();
        }
        return { ok: true, cleared: cones.length, message: `清除 ${cones.length} 个视野锥` };
      }
      case 'add_view_cone': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const tok = findAgentTokenByName(args.agent);
        if (!tok) return { ok: false, error: `${args.agent} 不在画板上` };
        const cx = (tok.left || 0) + ((tok.width || 0) * (tok.scaleX || 1)) / 2;
        const cy = (tok.top || 0) + ((tok.height || 0) * (tok.scaleY || 1)) / 2;
        // 解析 direction:数字 = 角度,否则当 callout
        let dirDeg = NaN;
        const dirStr = String(args.direction || '').trim();
        if (/^-?\d+(\.\d+)?$/.test(dirStr)) {
          dirDeg = ((parseFloat(dirStr) % 360) + 360) % 360;
        } else {
          const loc = resolveCalloutLocation(dirStr);
          if (!loc) return { ok: false, error: `direction「${dirStr}」既不是数字角度也不是有效 callout` };
          const dx = loc.x - cx, dy = loc.y - cy;
          dirDeg = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
        }
        const angleW = Math.max(10, Math.min(180, Number(args.angle_deg) || 90));
        const dist = Math.max(50, Math.min(600, Number(args.distance_px) || 200));
        const colorMap = {
          yellow: 'rgba(253,224,71,0.32)',
          cyan: 'rgba(34,211,238,0.32)',
          green: 'rgba(74,222,128,0.32)',
          red: 'rgba(248,113,113,0.32)',
        };
        const c = String(args.color || 'yellow').toLowerCase();
        const fill = colorMap[c] || colorMap.yellow;
        const stroke = fill.replace('0.32', '0.85');
        // 算扇形 path:start angle = dir - w/2, end angle = dir + w/2
        const startRad = (dirDeg - angleW / 2) * Math.PI / 180;
        const endRad = (dirDeg + angleW / 2) * Math.PI / 180;
        const sx = cx + Math.cos(startRad) * dist;
        const sy = cy + Math.sin(startRad) * dist;
        const ex = cx + Math.cos(endRad) * dist;
        const ey = cy + Math.sin(endRad) * dist;
        const largeArc = angleW > 180 ? 1 : 0;
        const pathStr = `M ${cx},${cy} L ${sx},${sy} A ${dist},${dist} 0 ${largeArc} 1 ${ex},${ey} Z`;
        const cone = new fabric.Path(pathStr, {
          fill, stroke, strokeWidth: 2,
          objectCaching: false,
          data: { type: 'circle', uid: newUid(), preset: 'view_cone', agent: args.agent, direction_deg: dirDeg },
        });
        canvas.add(cone);
        // 推到 token 下面但在 background 上方
        canvas.sendToBack(cone);
        if (canvas.backgroundImage) canvas.sendToBack(canvas.backgroundImage);
        canvas.requestRenderAll();
        recordState();
        return {
          ok: true,
          agent: args.agent,
          direction: dirStr,
          direction_deg: +dirDeg.toFixed(1),
          angle_deg: angleW,
          distance_px: dist,
          color: c,
          message: `${args.agent} 视野锥 → ${dirStr}(${angleW}° / ${dist}px)`,
        };
      }
      case 'add_warning_zone': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const loc = resolveCalloutLocation(args.callout);
        if (!loc) return { ok: false, error: `callout「${args.callout}」未找到` };
        const r = Math.max(30, Math.min(200, Number(args.radius_px) || 60));
        const circle = new fabric.Circle({
          left: loc.x - r,
          top: loc.y - r,
          radius: r,
          fill: 'rgba(239,68,68,0.15)',
          stroke: '#ef4444',
          strokeWidth: 3,
          strokeDashArray: [10, 6],
          data: { type: 'circle', uid: newUid(), preset: 'warning' },
        });
        canvas.add(circle);
        // 可选警告文字
        if (args.message) {
          const txt = '⚠ ' + String(args.message).slice(0, 30);
          const label = new fabric.Text(txt, {
            left: loc.x,
            top: loc.y - r - 14,
            originX: 'center',
            originY: 'center',
            fontSize: 14,
            fontFamily: 'sans-serif',
            fontWeight: '700',
            fill: '#fef2f2',
            stroke: '#7f1d1d',
            strokeWidth: 3,
            paintFirst: 'stroke',
            data: { type: 'text', uid: newUid(), preset: 'warning_label' },
          });
          canvas.add(label);
        }
        canvas.requestRenderAll();
        recordState();
        return {
          ok: true,
          callout: args.callout,
          radius_px: r,
          message_text: args.message || null,
          position: { x: Math.round(loc.x), y: Math.round(loc.y) },
          message: `在「${args.callout}」画 ⚠ 警告区(${r}px${args.message ? ` · ${args.message}` : ''})`,
        };
      }
      case 'clear_utility_markers': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const filter = String(args.type || '').toLowerCase().trim();
        const presetMap = {
          smoke: ['smoke'],
          flash: ['flash'],
          molly: ['molly_outer', 'molly_inner'],
        };
        const allPresets = ['smoke', 'flash', 'molly_outer', 'molly_inner'];
        const targetPresets = filter && presetMap[filter] ? presetMap[filter] : allPresets;
        const toRemove = canvas.getObjects().filter(o => {
          if (!o.data || o.data.type !== 'circle') return false;
          return targetPresets.includes(o.data.preset);
        });
        toRemove.forEach(o => canvas.remove(o));
        if (toRemove.length) {
          canvas.requestRenderAll();
          recordState();
        }
        return {
          ok: true,
          cleared: toRemove.length,
          filter: filter || 'all',
          message: `清除 ${toRemove.length} 个 ${filter || 'smoke/flash/molly'} marker`,
        };
      }
      case 'add_molly_marker': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const loc = resolveCalloutLocation(args.callout);
        if (!loc) return { ok: false, error: `callout「${args.callout}」未找到` };
        const r = Math.max(20, Math.min(120, Number(args.radius_px) || 40));
        // 双层:外圈半透明红 + 内圈橙黄
        const outer = new fabric.Circle({
          left: loc.x - r,
          top: loc.y - r,
          radius: r,
          fill: 'rgba(239,68,68,0.45)',         // 红
          stroke: 'rgba(248,113,113,0.85)',
          strokeWidth: 2,
          strokeDashArray: [4, 3],
          data: { type: 'circle', uid: newUid(), preset: 'molly_outer' },
        });
        const innerR = Math.round(r * 0.55);
        const inner = new fabric.Circle({
          left: loc.x - innerR,
          top: loc.y - innerR,
          radius: innerR,
          fill: 'rgba(251,146,60,0.7)',          // 橙
          stroke: 'rgba(253,224,71,0.9)',        // 黄边
          strokeWidth: 2,
          data: { type: 'circle', uid: newUid(), preset: 'molly_inner' },
        });
        canvas.add(outer);
        canvas.add(inner);
        canvas.requestRenderAll();
        recordState();
        return {
          ok: true,
          callout: args.callout,
          radius_px: r,
          position: { x: Math.round(loc.x), y: Math.round(loc.y) },
          message: `在「${args.callout}」画火分子(外圈 ${r}px / 内圈 ${innerR}px)`,
        };
      }
      case 'add_flash_marker': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const loc = resolveCalloutLocation(args.callout);
        if (!loc) return { ok: false, error: `callout「${args.callout}」未找到` };
        const colorMap = {
          yellow: 'rgba(253,224,71,0.75)',
          white: 'rgba(255,255,255,0.85)',
          cyan: 'rgba(34,211,238,0.7)',
          orange: 'rgba(251,146,60,0.75)',
        };
        const c = String(args.color || 'yellow').toLowerCase();
        const fill = colorMap[c] || colorMap.yellow;
        const r = Math.max(15, Math.min(80, Number(args.radius_px) || 28));
        const circle = new fabric.Circle({
          left: loc.x - r,
          top: loc.y - r,
          radius: r,
          fill,
          stroke: '#fff',
          strokeWidth: 2,
          strokeDashArray: [3, 3],
          shadow: new fabric.Shadow({ color: fill, blur: 18, offsetX: 0, offsetY: 0 }),
          data: { type: 'circle', uid: newUid(), preset: 'flash', flash_color: c },
        });
        canvas.add(circle);
        canvas.requestRenderAll();
        recordState();
        return {
          ok: true,
          callout: args.callout,
          color: c,
          radius_px: r,
          position: { x: Math.round(loc.x), y: Math.round(loc.y) },
          message: `在「${args.callout}」画 ${c} 闪光(半径 ${r}px)`,
        };
      }
      case 'add_smoke_marker': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const loc = resolveCalloutLocation(args.callout);
        if (!loc) return { ok: false, error: `callout「${args.callout}」未找到` };
        const colorMap = {
          gray: 'rgba(180,180,180,0.5)',
          white: 'rgba(255,255,255,0.55)',
          black: 'rgba(20,20,20,0.55)',
          red: 'rgba(248,113,113,0.5)',     // 粉烟 / 钢锁
          blue: 'rgba(96,165,250,0.5)',     // 永猎
          purple: 'rgba(167,139,250,0.5)',  // 紫烟
        };
        const c = String(args.color || 'gray').toLowerCase();
        const fill = colorMap[c] || colorMap.gray;
        const r = Math.max(20, Math.min(150, Number(args.radius_px) || 50));
        const circle = new fabric.Circle({
          left: loc.x - r,
          top: loc.y - r,
          radius: r,
          fill,
          stroke: 'rgba(255,255,255,0.7)',
          strokeWidth: 2,
          strokeDashArray: [6, 4],
          data: { type: 'circle', uid: newUid(), preset: 'smoke', smoke_color: c },
        });
        canvas.add(circle);
        canvas.sendToBack(circle);
        // 比 callout text 高,但比 token 低(callout 在最底,token 在上)
        if (canvas.backgroundImage) canvas.sendToBack(canvas.backgroundImage);
        canvas.requestRenderAll();
        recordState();
        return {
          ok: true,
          callout: args.callout,
          color: c,
          radius_px: r,
          position: { x: Math.round(loc.x), y: Math.round(loc.y) },
          message: `在「${args.callout}」画 ${c} 烟(半径 ${r}px)`,
        };
      }
      case 'get_agents_in_callout': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const loc = resolveCalloutLocation(args.callout);
        if (!loc) return { ok: false, error: `callout「${args.callout}」未找到` };
        const radius = Math.max(10, Math.min(500, Number(args.radius_px) || 100));
        const agents = canvas.getObjects().filter(o => o.data && o.data.type === 'agent');
        const hits = [];
        for (const a of agents) {
          const cx = (a.left || 0) + ((a.width || 0) * (a.scaleX || 1)) / 2;
          const cy = (a.top || 0) + ((a.height || 0) * (a.scaleY || 1)) / 2;
          const d = Math.hypot(loc.x - cx, loc.y - cy);
          if (d <= radius) {
            hits.push({
              agent: a.data?.name || '?',
              distance_px: Math.round(d),
              position: { x: Math.round(cx), y: Math.round(cy) },
            });
          }
        }
        hits.sort((p, q) => p.distance_px - q.distance_px);
        return {
          ok: true,
          callout: args.callout,
          radius_px: radius,
          total_tokens: agents.length,
          matched: hits.length,
          agents: hits,
          message: hits.length
            ? `「${args.callout}」半径 ${radius}px 内有 ${hits.length} 个 agent:${hits.map(h => h.agent).join(' / ')}`
            : `「${args.callout}」半径 ${radius}px 内无 agent token`,
        };
      }
      case 'select_all_agents': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const agents = canvas.getObjects().filter(o => o.data && o.data.type === 'agent');
        if (!agents.length) return { ok: true, count: 0, message: '当前回合无 agent token' };
        canvas.discardActiveObject();
        const sel = new fabric.ActiveSelection(agents, { canvas });
        canvas.setActiveObject(sel);
        canvas.requestRenderAll();
        return {
          ok: true,
          count: agents.length,
          agents: agents.map(a => a.data?.name || '?'),
          message: `已选中 ${agents.length} 个 agent token`,
        };
      }
      case 'get_tool_schema': {
        if (!args.name) return { ok: false, error: 'name 必填' };
        const decls = getAiToolDecls();
        const fns = (decls[0] && decls[0].functionDeclarations) || [];
        const found = fns.find(f => f.name === args.name);
        if (!found) {
          const close = fns
            .filter(f => f.name.includes(args.name) || args.name.includes(f.name))
            .slice(0, 5)
            .map(f => f.name);
          return {
            ok: false,
            error: `工具「${args.name}」不存在`,
            suggestions: close,
          };
        }
        return {
          ok: true,
          name: found.name,
          description: found.description || '',
          parameters: found.parameters || { type: 'object', properties: {} },
          message: `工具「${found.name}」schema 已返回`,
        };
      }
      case 'find_arrows_through_callout': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const loc = resolveCalloutLocation(args.callout);
        if (!loc) return { ok: false, error: `callout「${args.callout}」未找到。先调 list_callouts。` };
        const tol = Math.max(10, Math.min(300, Number(args.tolerance_px) || 60));
        const arrows = canvas.getObjects().filter(o => o.data && o.data.type === 'arrow');
        if (!arrows.length) return { ok: true, count: 0, arrows: [], message: '当前回合无箭头' };
        const hits = [];
        for (const a of arrows) {
          const x1 = a.x1 || 0, y1 = a.y1 || 0, x2 = a.x2 || 0, y2 = a.y2 || 0;
          const dFrom = Math.hypot(loc.x - x1, loc.y - y1);
          const dTo = Math.hypot(loc.x - x2, loc.y - y2);
          const which = dFrom <= tol && dTo <= tol
            ? 'both'
            : dFrom <= tol ? 'from' : dTo <= tol ? 'to' : null;
          if (!which) continue;
          hits.push({
            endpoint: which,
            from: { x: Math.round(x1), y: Math.round(y1) },
            to: { x: Math.round(x2), y: Math.round(y2) },
            from_dist: Math.round(dFrom),
            to_dist: Math.round(dTo),
            color: a.stroke || '#fff',
            dashed: !!(a.strokeDashArray && a.strokeDashArray.length),
          });
        }
        hits.sort((p, q) => Math.min(p.from_dist, p.to_dist) - Math.min(q.from_dist, q.to_dist));
        return {
          ok: true,
          callout: args.callout,
          tolerance_px: tol,
          count: hits.length,
          arrows: hits.slice(0, 15),
          message: hits.length
            ? `${hits.length} 条箭头端点在「${args.callout}」附近(< ${tol}px)`
            : `「${args.callout}」附近 ${tol}px 内无箭头端点`,
        };
      }
      case 'pulse_token': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const tok = findAgentTokenByName(args.agent);
        if (!tok) return { ok: false, error: `${args.agent} 不在画板上` };
        const count = Math.max(1, Math.min(8, Number(args.count) || 3));
        const colorMap = {
          yellow: '#fde047', red: '#f87171', cyan: '#22d3ee',
          green: '#4ade80', orange: '#fb923c',
        };
        const color = colorMap[String(args.color || 'yellow').toLowerCase()] || '#fde047';
        // 保存原 shadow 以便恢复
        const originalShadow = tok.shadow || null;
        let i = 0;
        const pulse = () => {
          if (i >= count) {
            tok.set({ shadow: originalShadow });
            canvas.requestRenderAll();
            return;
          }
          tok.set({ shadow: new fabric.Shadow({ color, blur: 25, offsetX: 0, offsetY: 0 }) });
          canvas.requestRenderAll();
          setTimeout(() => {
            tok.set({ shadow: originalShadow });
            canvas.requestRenderAll();
            i++;
            setTimeout(pulse, 220);
          }, 220);
        };
        pulse();
        return {
          ok: true,
          agent: args.agent,
          count,
          color: args.color || 'yellow',
          duration_ms: count * 440,
          message: `${args.agent} 闪 ${count} 次(${color},约 ${count * 440}ms)`,
        };
      }
      case 'replace_token_agent': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        if (!args.old_agent || !args.new_agent) return { ok: false, error: 'old_agent / new_agent 必填' };
        const oldTok = findAgentTokenByName(args.old_agent);
        if (!oldTok) return { ok: false, error: `${args.old_agent} 不在画板上` };
        const newAgent = state.agents.find(a => nameOf(a) === args.new_agent || a.displayName === args.new_agent);
        if (!newAgent) return { ok: false, error: `${args.new_agent} 不在白名单(用国服中文名)` };
        // 记录原 token uid + 中心坐标
        const oldUid = oldTok.data && oldTok.data.uid;
        const cx = (oldTok.left || 0) + ((oldTok.width || 0) * (oldTok.scaleX || 1)) / 2;
        const cy = (oldTok.top || 0) + ((oldTok.height || 0) * (oldTok.scaleY || 1)) / 2;
        // 删旧 token
        canvas.remove(oldTok);
        // 加新 token,记录 add 前的 obj 数,新 token 是最后一个
        const beforeCount = canvas.getObjects().length;
        addAgentToken(newAgent, cx, cy);
        const newTok = canvas.getObjects()[canvas.getObjects().length - 1];
        const newUid = newTok && newTok.data && newTok.data.uid;
        // 把箭头绑定从 oldUid 改成 newUid(避免下一次 token 移动找不到 endpoints)
        let rebound = 0;
        if (oldUid && newUid) {
          canvas.getObjects().forEach(o => {
            if (!o.data || o.data.type !== 'arrow') return;
            if (o.data.fromAgentUid === oldUid) {
              o.data.fromAgentUid = newUid;
              rebound++;
            }
            if (o.data.toAgentUid === oldUid) {
              o.data.toAgentUid = newUid;
              rebound++;
            }
          });
        }
        canvas.requestRenderAll();
        recordState();
        return {
          ok: true,
          old_agent: args.old_agent,
          new_agent: args.new_agent,
          position: { x: Math.round(cx), y: Math.round(cy) },
          rebound_arrows: rebound,
          message: `${args.old_agent} → ${args.new_agent}(位置保留${rebound ? `,重绑 ${rebound} 个箭头端点` : ''})`,
        };
      }
      case 'find_overlapping_tokens': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const agents = canvas.getObjects().filter(o => o.data && o.data.type === 'agent');
        if (agents.length < 2) return { ok: true, count: 0, pairs: [], message: 'token 不足 2 个,无可比较' };
        const threshold = Math.max(1, Math.min(500, Number(args.threshold_px) || 30));
        const pairs = [];
        for (let i = 0; i < agents.length; i++) {
          for (let j = i + 1; j < agents.length; j++) {
            const a = agents[i], b = agents[j];
            const ax = (a.left || 0) + ((a.width || 0) * (a.scaleX || 1)) / 2;
            const ay = (a.top || 0) + ((a.height || 0) * (a.scaleY || 1)) / 2;
            const bx = (b.left || 0) + ((b.width || 0) * (b.scaleX || 1)) / 2;
            const by = (b.top || 0) + ((b.height || 0) * (b.scaleY || 1)) / 2;
            const d = Math.hypot(ax - bx, ay - by);
            if (d < threshold) {
              pairs.push({
                agent1: a.data?.name || '?',
                agent2: b.data?.name || '?',
                distance_px: Math.round(d),
                midpoint: { x: Math.round((ax + bx) / 2), y: Math.round((ay + by) / 2) },
              });
            }
          }
        }
        pairs.sort((p, q) => p.distance_px - q.distance_px);
        return {
          ok: true,
          threshold_px: threshold,
          total_tokens: agents.length,
          count: pairs.length,
          pairs: pairs.slice(0, 20),
          message: pairs.length
            ? `发现 ${pairs.length} 对 token 距离 < ${threshold}px(最近 ${pairs[0].agent1} & ${pairs[0].agent2} ${pairs[0].distance_px}px)`
            : `${agents.length} 个 token 全部距离 ≥ ${threshold}px,无堆叠`,
        };
      }
      case 'get_map_summary': {
        if (!state.currentMap) return { ok: false, error: '当前未选地图' };
        const m = state.currentMap;
        const uniqueCallouts = new Set();
        (m.callouts || []).forEach(c => c.regionName && uniqueCallouts.add(c.regionName));
        const lineups = typeof getCurrentMapLineups === 'function' ? getCurrentMapLineups() : [];
        const onCanvas = canvas ? canvas.getObjects().filter(o => o.data && o.data.type === 'agent').length : 0;
        return {
          ok: true,
          map_name: state.currentMapName,
          uuid: m.uuid,
          callout_count: uniqueCallouts.size,
          lineup_count: lineups.length,
          rated_lineups: lineups.filter(lu => typeof lu.ai_score === 'number').length,
          round_count: (state.rounds && state.rounds.length) || 0,
          current_round_idx: state.currentRoundIndex,
          agents_on_canvas: onCanvas,
          background_loaded: !!(canvas && canvas.backgroundImage),
          callouts_visible: !!state.calloutsVisible,
          message: `${state.currentMapName}:${uniqueCallouts.size} callout / ${lineups.length} lineup / ${(state.rounds || []).length} 回合(当前 #${state.currentRoundIndex + 1})/ 画板 ${onCanvas} agent`,
        };
      }
      case 'list_callouts_with_position': {
        if (!state.currentMap || !state.currentMap.callouts) return { ok: false, error: '当前未选地图' };
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const map = state.currentMap;
        const bgImg = canvas.backgroundImage;
        if (!bgImg) return { ok: false, error: '地图背景未就绪' };
        const cw = canvas.getWidth(), ch = canvas.getHeight();
        const scale = bgImg.scaleX;
        const imgW = bgImg.width * scale;
        const imgH = bgImg.height * scale;
        const offsetX = cw / 2 - imgW / 2;
        const offsetY = ch / 2 - imgH / 2;
        const limit = Math.max(1, Math.min(200, Number(args.limit) || 50));
        const seen = new Set();
        const out = [];
        for (const c of map.callouts) {
          if (!c.regionName || !c.location || seen.has(c.regionName)) continue;
          const [nx, ny] = calloutNorm(map, c);
          if (nx < 0 || nx > 1 || ny < 0 || ny > 1) continue;
          const px = offsetX + nx * imgW;
          const py = offsetY + ny * imgH;
          seen.add(c.regionName);
          out.push({
            name: c.regionName,
            x: Math.round(px),
            y: Math.round(py),
            nx: +nx.toFixed(3),
            ny: +ny.toFixed(3),
          });
          if (out.length >= limit) break;
        }
        return {
          ok: true,
          map: state.currentMapName,
          count: out.length,
          callouts: out,
          message: `${state.currentMapName} ${out.length} callout(含坐标)`,
        };
      }
      case 'get_lineup_stats': {
        const all = typeof getCurrentMapLineups === 'function' ? getCurrentMapLineups() : [];
        if (!all.length) return { ok: true, total: 0, message: '当前地图无 Lineup' };
        const byType = {};
        const bySite = {};
        const byAgent = {};
        let scored = 0;
        let scoreSum = 0;
        let starred = 0;
        for (const lu of all) {
          const t = lu.type || '(unset)';
          byType[t] = (byType[t] || 0) + 1;
          const s = lu.site || '(unset)';
          bySite[s] = (bySite[s] || 0) + 1;
          const ag = lu.agent?.name || '(unset)';
          byAgent[ag] = (byAgent[ag] || 0) + 1;
          if (typeof lu.ai_score === 'number') {
            scored++;
            scoreSum += lu.ai_score;
          }
          if (lu.starred) starred++;
        }
        const avgScore = scored ? +(scoreSum / scored).toFixed(2) : null;
        return {
          ok: true,
          total: all.length,
          by_type: byType,
          by_site: bySite,
          by_agent: byAgent,
          rated_count: scored,
          rated_avg_score: avgScore,
          starred_count: starred,
          message: `共 ${all.length} 个 Lineup(${scored} 已评分 / 平均 ${avgScore ?? '—'} 分 / ⭐ ${starred} 收藏)`,
        };
      }
      case 'clear_focus': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const agents = canvas.getObjects().filter(o => o.data && o.data.type === 'agent');
        let restored = 0;
        agents.forEach(a => {
          if (a.opacity !== 1 || a.shadow) {
            a.set({ opacity: 1, shadow: null });
            restored++;
          }
        });
        if (restored) {
          canvas.requestRenderAll();
          recordState();
        }
        return { ok: true, restored, message: `恢复 ${restored} 个 token(opacity 1,清描边)` };
      }
      case 'describe_my_capabilities': {
        const decls = getAiToolDecls();
        const fns = (decls[0] && decls[0].functionDeclarations) || [];
        // 按 name 前缀粗分大类
        const cats = {
          add: [], list: [], get: [], set: [], find: [], clear: [],
          move: [], delete: [], save: [], apply: [], toggle: [],
          start: [], stop: [], pause: [], select: [], copy: [],
          rename: [], reorder: [], new: [], goto: [], redo: [], undo: [],
          analyze: [], search: [], suggest: [], rate: [],
          export: [], generate: [], request: [], duplicate: [],
          batch: [], swap: [], reset: [], zoom: [], highlight: [],
          tint: [], play: [], pick: [], show: [], describe: [],
          random: [], create: [],
        };
        const other = [];
        for (const f of fns) {
          const head = f.name.split('_')[0];
          if (cats[head] !== undefined) cats[head].push(f.name);
          else other.push(f.name);
        }
        const grouped = Object.fromEntries(
          Object.entries(cats).filter(([, v]) => v.length).map(([k, v]) => [k, v])
        );
        if (other.length) grouped.other = other;
        const provider = (typeof getCurrentProvider === 'function') ? getCurrentProvider() : 'gemini';
        const model = localStorage.getItem(AI_MODEL_KEY) || 'gemini-2.0-flash-exp';
        const grounding = (typeof isGroundingOn === 'function') ? isGroundingOn() : false;
        const kbSize = (typeof _knowledgeBase !== 'undefined' && Array.isArray(_knowledgeBase)) ? _knowledgeBase.length : 0;
        return {
          ok: true,
          identity: 'Valorant 战术教练(国服译名严格)',
          tool_count: fns.length,
          tool_categories: grouped,
          provider,
          model,
          grounding_on: grounding,
          knowledge_chunks: kbSize,
          maps_supported: (state && state.maps && state.maps.length) || 0,
          agents_supported: (state && state.agents && state.agents.length) || 0,
          message: `我是 Valorant 战术教练,${fns.length} 工具 · ${kbSize} chunk KB · ${provider}/${model}${grounding ? ' · 🌐 Grounding on' : ''}`,
        };
      }
      case 'list_my_tools': {
        const decls = getAiToolDecls();
        const fns = (decls[0] && decls[0].functionDeclarations) || [];
        const q = String(args.query || '').toLowerCase().trim();
        const limit = Math.max(1, Math.min(100, Number(args.limit) || 30));
        let list = fns.map(f => ({
          name: f.name,
          description: (f.description || '').slice(0, 100),
        }));
        if (q) {
          list = list.filter(t =>
            t.name.toLowerCase().includes(q) ||
            t.description.toLowerCase().includes(q)
          );
        }
        return {
          ok: true,
          total: fns.length,
          matched: list.length,
          tools: list.slice(0, limit),
          message: q
            ? `「${q}」匹配 ${list.length} / ${fns.length} 工具`
            : `共 ${fns.length} 个工具`,
        };
      }
      case 'list_lineups_by_type': {
        const all = typeof getCurrentMapLineups === 'function' ? getCurrentMapLineups() : [];
        if (!all.length) return { ok: true, count: 0, lineups: [], message: '当前地图无 Lineup' };
        const t = String(args.type || '').toLowerCase().trim();
        if (!t) return { ok: false, error: 'type 必填(smoke/flash/molly/recon/setup)' };
        const limit = Math.max(1, Math.min(100, Number(args.limit) || 20));
        const matches = all.filter(lu => (lu.type || '').toLowerCase() === t);
        return {
          ok: true,
          type: t,
          count: matches.length,
          lineups: matches.slice(0, limit).map(lu => ({
            id: lu.id,
            name: lu.name,
            agent: lu.agent?.name || '',
            ability: lu.ability?.name || '',
            site: lu.site || '',
            difficulty: lu.difficulty || 0,
            ai_score: typeof lu.ai_score === 'number' ? lu.ai_score : null,
            starred: !!lu.starred,
          })),
          message: `type=「${t}」匹配 ${matches.length} 个 Lineup`,
        };
      }
      case 'pick_random_lineup': {
        const all = typeof getCurrentMapLineups === 'function' ? getCurrentMapLineups() : [];
        if (!all.length) return { ok: false, error: '当前地图无 Lineup' };
        const minScore = Math.max(0, Math.min(10, Number(args.min_score) || 0));
        const typeFilter = args.type ? String(args.type).toLowerCase() : '';
        let pool = all;
        if (minScore > 0) pool = pool.filter(lu => typeof lu.ai_score === 'number' && lu.ai_score >= minScore);
        if (typeFilter) pool = pool.filter(lu => (lu.type || '').toLowerCase() === typeFilter);
        if (!pool.length) return { ok: false, error: `没有 lineup 符合 min_score=${minScore} type=${typeFilter || '*'}` };
        const pick = pool[Math.floor(Math.random() * pool.length)];
        return {
          ok: true,
          id: pick.id,
          name: pick.name,
          agent: pick.agent?.name || '',
          ability: pick.ability?.name || '',
          type: pick.type || '',
          site: pick.site || '',
          ai_score: typeof pick.ai_score === 'number' ? pick.ai_score : null,
          tags: pick.tags || [],
          pool_size: pool.length,
          message: `随机抽到「${pick.name}」(${pick.agent?.name || '?'} · ${pick.type || '?'} · 从 ${pool.length} 个候选中选出)`,
        };
      }
      case 'suggest_agents_for_role': {
        if (!state || !Array.isArray(state.agents) || !state.agents.length) {
          return { ok: false, error: 'agents 未加载' };
        }
        const r = String(args.role || '').trim();
        const norm = r.charAt(0).toUpperCase() + r.slice(1).toLowerCase();
        if (!['Duelist', 'Initiator', 'Sentinel', 'Controller'].includes(norm)) {
          return { ok: false, error: `role 必须是 Duelist/Initiator/Sentinel/Controller,收到「${args.role}」` };
        }
        const limit = Math.max(1, Math.min(15, Number(args.limit) || 5));
        const pool = state.agents.filter(a => roleOf(a) === norm);
        if (!pool.length) return { ok: false, error: `${norm} 找不到任何特工(数据可能未加载)` };
        // 在画板上的标记
        const onCanvas = new Set();
        if (canvas) {
          canvas.getObjects().forEach(o => {
            if (o.data && o.data.type === 'agent' && o.data.agentId) onCanvas.add(o.data.agentId);
          });
        }
        const list = pool.slice(0, limit).map(a => ({
          name: nameOf(a),
          uuid: a.uuid,
          on_canvas: onCanvas.has(a.uuid),
        }));
        const labelZh = { Duelist: '决斗位', Initiator: '先锋位', Sentinel: '哨位', Controller: '控场位' };
        return {
          ok: true,
          role: norm,
          role_zh: labelZh[norm],
          count: list.length,
          total_for_role: pool.length,
          agents: list,
          message: `${labelZh[norm]} 共 ${pool.length} 个特工,top ${list.length}: ${list.map(a => a.name).join(' / ')}`,
        };
      }
      case 'list_top_lineups': {
        const all = typeof getCurrentMapLineups === 'function' ? getCurrentMapLineups() : [];
        if (!all.length) return { ok: true, count: 0, lineups: [], message: '当前地图无 Lineup' };
        const minScore = Math.max(1, Math.min(10, Number(args.min_score) || 7));
        const limit = Math.max(1, Math.min(50, Number(args.limit) || 10));
        const scored = all
          .filter(lu => typeof lu.ai_score === 'number' && lu.ai_score >= minScore)
          .sort((a, b) => (b.ai_score || 0) - (a.ai_score || 0))
          .slice(0, limit);
        return {
          ok: true,
          count: scored.length,
          min_score: minScore,
          total_rated: all.filter(lu => typeof lu.ai_score === 'number').length,
          lineups: scored.map(lu => ({
            id: lu.id,
            name: lu.name,
            agent: lu.agent?.name || '',
            type: lu.type || '',
            site: lu.site || '',
            ai_score: lu.ai_score,
            ai_reasoning: (lu.ai_reasoning || '').slice(0, 100),
          })),
          message: scored.length
            ? `共 ${scored.length} 个 lineup ≥ ${minScore} 分(top ${limit})`
            : `当前地图无 ai_score ≥ ${minScore} 的 lineup`,
        };
      }
      case 'list_all_rounds': {
        if (!state || !Array.isArray(state.rounds)) return { ok: false, error: 'rounds 未初始化' };
        const rounds = state.rounds.map((r, i) => {
          let objCount = 0;
          try {
            if (r.snapshot) {
              const snap = typeof r.snapshot === 'string' ? JSON.parse(r.snapshot) : r.snapshot;
              objCount = Array.isArray(snap.objects) ? snap.objects.length : 0;
            } else if (i === state.currentRoundIndex && canvas) {
              objCount = canvas.getObjects().length;
            }
          } catch {}
          return {
            idx: i,
            name: r.name || `回合 ${i + 1}`,
            note: r.note || '',
            object_count: objCount,
            is_active: i === state.currentRoundIndex,
          };
        });
        return {
          ok: true,
          count: rounds.length,
          active_idx: state.currentRoundIndex,
          rounds,
          message: `共 ${rounds.length} 个回合(当前 #${state.currentRoundIndex + 1} ${state.rounds[state.currentRoundIndex]?.name || ''})`,
        };
      }
      case 'set_focus_agent': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const agents = canvas.getObjects().filter(o => o.data && o.data.type === 'agent');
        if (!agents.length) return { ok: true, message: '无 agent token 可聚焦' };
        // 清除模式:不传 agent → 全部恢复
        if (!args.agent) {
          agents.forEach(a => {
            a.set({ opacity: 1, shadow: null });
          });
          canvas.requestRenderAll();
          recordState();
          return { ok: true, focused: null, message: '已取消聚焦,所有 token 恢复' };
        }
        const target = findAgentTokenByName(args.agent);
        if (!target) return { ok: false, error: `${args.agent} 不在画板上` };
        agents.forEach(a => {
          if (a === target) {
            a.set({
              opacity: 1,
              shadow: new fabric.Shadow({ color: '#fde047', blur: 15, offsetX: 0, offsetY: 0 }),
            });
          } else {
            a.set({ opacity: 0.35, shadow: null });
          }
        });
        canvas.requestRenderAll();
        recordState();
        return {
          ok: true,
          focused: args.agent,
          dimmed_count: agents.length - 1,
          message: `聚焦 ${args.agent}(其他 ${agents.length - 1} 个 token dim 到 35%)`,
        };
      }
      case 'get_callout_distance': {
        if (!args.from || !args.to) return { ok: false, error: 'from / to 必填' };
        const a = resolveCalloutLocation(args.from);
        const b = resolveCalloutLocation(args.to);
        if (!a) return { ok: false, error: `from callout「${args.from}」未找到` };
        if (!b) return { ok: false, error: `to callout「${args.to}」未找到` };
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const px = Math.round(Math.hypot(dx, dy));
        const W = (canvas && canvas.width) || 1024;
        const H = (canvas && canvas.height) || 1024;
        const nx = dx / W;
        const ny = dy / H;
        const norm = Math.hypot(nx, ny);
        // 粗估走位秒数(默认特工 ~6.75 速度,画板 1024px 对应地图 ~140 米,粗估 1px ≈ 0.137m,走 1m ≈ 0.15s)
        const meters_approx = px * 0.137;
        const seconds_approx = +(meters_approx * 0.15).toFixed(1);
        return {
          ok: true,
          from: args.from,
          to: args.to,
          from_xy: { x: Math.round(a.x), y: Math.round(a.y) },
          to_xy: { x: Math.round(b.x), y: Math.round(b.y) },
          distance_px: px,
          distance_norm: +norm.toFixed(3),
          walk_seconds_est: seconds_approx,
          message: `${args.from} → ${args.to} 直线 ${px}px(约 ${seconds_approx}s 走位)`,
        };
      }
      case 'add_token_outline': {
        const tok = findAgentTokenByName(args.agent);
        if (!tok) return { ok: false, error: `${args.agent} 不在画板上` };
        const colorMap = {
          yellow: '#fde047', red: '#f87171', green: '#4ade80', blue: '#60a5fa',
          purple: '#c084fc', cyan: '#22d3ee', orange: '#fb923c', white: '#ffffff',
        };
        const c = String(args.color || 'yellow').toLowerCase();
        const w = Math.max(1, Math.min(8, Number(args.width) || 3));
        // fabric Group 没有原生 stroke;给 token 加 shadow 模拟 outline glow
        if (c === 'none') {
          tok.set({ shadow: null });
        } else {
          const hex = colorMap[c] || c;
          tok.set({ shadow: new fabric.Shadow({ color: hex, blur: w * 4, offsetX: 0, offsetY: 0 }) });
        }
        canvas.requestRenderAll();
        recordState();
        return {
          ok: true,
          agent: args.agent,
          outline: c,
          width: w,
          message: c === 'none' ? `已移除 ${args.agent} 描边` : `${args.agent} 加 ${c} 描边(${w}px glow)`,
        };
      }
      case 'find_nearest_token': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const loc = resolveCalloutLocation(args.location);
        if (!loc) return { ok: false, error: `callout「${args.location}」未找到。先调 list_callouts。` };
        const agents = canvas.getObjects().filter(o => o.data && o.data.type === 'agent');
        if (!agents.length) return { ok: true, count: 0, message: '当前回合无任何 agent token' };
        const ranked = agents.map(a => {
          const cx = (a.left || 0) + ((a.width || 0) * (a.scaleX || 1)) / 2;
          const cy = (a.top || 0) + ((a.height || 0) * (a.scaleY || 1)) / 2;
          const d = Math.hypot(loc.x - cx, loc.y - cy);
          return { token: a, dist: d, x: Math.round(cx), y: Math.round(cy) };
        }).sort((p, q) => p.dist - q.dist);
        const pick = args.farthest ? ranked[ranked.length - 1] : ranked[0];
        const here = nearestCallout(pick.x, pick.y);
        return {
          ok: true,
          target_callout: args.location,
          mode: args.farthest ? 'farthest' : 'nearest',
          agent: pick.token.data?.name || '',
          distance_px: Math.round(pick.dist),
          token_position: { x: pick.x, y: pick.y },
          token_callout: here?.name || null,
          all_distances: ranked.map(r => ({
            agent: r.token.data?.name || '',
            dist: Math.round(r.dist),
          })),
          message: `${args.farthest ? '最远' : '最近'} 的是「${pick.token.data?.name}」(距离 ${Math.round(pick.dist)}px,在 ${here?.name || '空位'})`,
        };
      }
      case 'list_arrows': {
        if (!canvas) return { ok: false, error: '画布未初始化' };
        const arrows = canvas.getObjects().filter(o => o.data && o.data.type === 'arrow');
        if (!arrows.length) return { ok: true, count: 0, arrows: [], message: '当前回合无箭头' };
        const tokenByUid = new Map();
        canvas.getObjects().forEach(o => {
          if (o.data && o.data.type === 'agent' && o.data.uid) tokenByUid.set(o.data.uid, o);
        });
        const arr = arrows.slice(0, 30).map(a => {
          const x1 = Math.round(a.x1 || 0), y1 = Math.round(a.y1 || 0);
          const x2 = Math.round(a.x2 || 0), y2 = Math.round(a.y2 || 0);
          const fromT = a.data.fromAgentUid && tokenByUid.get(a.data.fromAgentUid);
          const toT = a.data.toAgentUid && tokenByUid.get(a.data.toAgentUid);
          return {
            from: { x: x1, y: y1, agent: fromT?.data?.name || null },
            to: { x: x2, y: y2, agent: toT?.data?.name || null },
            length: Math.round(Math.hypot(x2 - x1, y2 - y1)),
            dashed: !!(a.strokeDashArray && a.strokeDashArray.length),
            width: a.strokeWidth || 2,
            color: a.stroke || '#fff',
            is_aim_line: !!a.data.isAimLine,
          };
        });
        return {
          ok: true,
          count: arrows.length,
          arrows: arr,
          message: `当前回合 ${arrows.length} 条箭头`,
        };
      }
      case 'list_lineups': {
        if (typeof getCurrentMapLineups !== 'function') return { ok: false, error: 'lineup module not loaded' };
        const all = getCurrentMapLineups();
        if (!all.length) return { ok: true, count: 0, lineups: [], message: '当前地图无 Lineup' };
        const out = all.map(lu => ({
          id: lu.id,
          name: lu.name,
          agent: lu.agent?.name || '',
          ability: lu.ability?.name || '',
          type: lu.type || '',
          site: lu.site || '',
          difficulty: lu.difficulty || 0,
          tags: lu.tags || [],
          starred: !!lu.starred,
          ai_score: typeof lu.ai_score === 'number' ? lu.ai_score : null,
          ai_reasoning: lu.ai_reasoning || '',
          objects: lu.objectCount || (lu.objects && lu.objects.length) || 0,
          ai_created: !!lu.aiCreated,
        }));
        return { ok: true, count: out.length, lineups: out, message: `当前地图 ${out.length} 个 Lineup` };
      }
      case 'rate_lineup': {
        const id = args.lineup_id;
        const score = parseInt(args.score, 10);
        if (!id) return { ok: false, error: 'lineup_id required' };
        if (isNaN(score) || score < 1 || score > 10) return { ok: false, error: 'score 必须 1-10 整数' };
        const all = getCurrentMapLineups();
        const lu = all.find(x => x.id === id);
        if (!lu) return { ok: false, error: `Lineup id "${id}" 不存在,先调 list_lineups` };
        lu.ai_score = score;
        lu.ai_reasoning = (args.reasoning || '').trim();
        lu.ai_rated_at = Date.now();
        saveLineupForCurrentMap(all);
        if (typeof refreshLineupList === 'function') refreshLineupList();
        return { ok: true, message: `${lu.name} → ⭐ AI ${score}/10${lu.ai_reasoning ? ' · ' + lu.ai_reasoning.slice(0, 40) : ''}` };
      }
      case 'save_as_lineup': {
        try {
          const objs = canvas.getObjects().filter(o => !o.data || (o.data.type !== 'callout' && o.data.type !== 'trail' && o.data.type !== 'align-guide'));
          if (!objs.length) return { ok: false, error: '画板空,没有对象可保存' };
          const result = _saveLineupFromObjects(objs, {
            name: args.name,
            type: args.type,
            site: args.site,
            difficulty: args.difficulty,
            description: args.description,
            tags: args.tags,
          });
          return { ok: true, message: `Lineup「${result.name}」已存入${state.currentMapName}库(${result.objectCount} 个对象)` };
        } catch (e) {
          return { ok: false, error: e.message };
        }
      }
      case 'list_templates': {
        if (typeof TEMPLATES === 'undefined' || !TEMPLATES.length) return { ok: false, error: 'No templates' };
        const list = TEMPLATES.map((t, i) => ({
          index: i,
          name: t.name,
          map: t.map,
          verified: !!t.verified,
          agent_count: (t.agents || []).length,
          description: t.description || '',
        }));
        return { ok: true, count: list.length, templates: list, message: `${list.length} templates(${list.filter(t => t.verified).length} verified)` };
      }
      case 'find_templates_by_map': {
        if (typeof TEMPLATES === 'undefined') return { ok: false, error: 'TEMPLATES unavailable' };
        const mapName = args.map || state.currentMapName || '';
        if (!mapName) return { ok: false, error: '未指定 map 且未选当前地图' };
        const filtered = TEMPLATES
          .map((t, i) => ({ ...t, index: i }))
          .filter(t => t.map.toLowerCase() === mapName.toLowerCase());
        return {
          ok: true,
          map: mapName,
          count: filtered.length,
          templates: filtered.map(t => ({
            index: t.index, name: t.name, verified: !!t.verified,
            description: t.description, agent_count: (t.agents || []).length,
          })),
          message: `${mapName} 有 ${filtered.length} 个 templates`,
        };
      }
      case 'apply_template': {
        const idx = args.template_index;
        if (typeof TEMPLATES === 'undefined' || typeof idx !== 'number' || idx < 0 || idx >= TEMPLATES.length) {
          return { ok: false, error: `Invalid template_index. 先调 list_templates() 取 index。` };
        }
        const tpl = TEMPLATES[idx];
        await applyTemplate(tpl);
        return { ok: true, message: `应用模板「${tpl.name}」(${(tpl.agents || []).length} agents, ${(tpl.smokes || []).length} 技能)` };
      }
      case 'set_grounding': {
        localStorage.setItem(AI_GROUNDING_KEY, args.on ? '1' : '0');
        // 同步 UI checkbox
        const cb = document.getElementById('aipGrounding');
        if (cb) cb.checked = !!args.on;
        if (typeof updateAipStatusTag === 'function') updateAipStatusTag();
        return { ok: true, message: `Grounding ${args.on ? '已开启' : '已关闭'}(下一轮生效)` };
      }
      case 'search_knowledge': {
        await loadKnowledgeBase();
        if (!_knowledgeFuse) return { ok: false, error: '知识库未就绪' };
        const hits = _knowledgeFuse.search(args.query || '', { limit: Math.min(20, args.limit || 5) });
        if (!hits.length) return { ok: true, count: 0, results: [], message: `「${args.query}」未匹配` };
        const results = hits.map(h => ({
          id: h.item.id,
          title: h.item.title,
          tags: h.item.tags,
          map: h.item.map,
          tier: h.item.tier,
          content: h.item.content.slice(0, 400) + (h.item.content.length > 400 ? '…' : ''),
          score: h.score?.toFixed(3),
        }));
        return { ok: true, count: results.length, results, message: `${results.length} hits 命中` };
      }
      case 'get_canvas_state': {
        const ctx = buildCanvasContext();
        // v91: 详细化 — 列出当前 round 内每个 token 的类型 + 位置 callout
        const objects = [];
        if (canvas) {
          canvas.getObjects().forEach(o => {
            if (!o.data) return;
            const d = o.data;
            if (['callout','trail','align-guide'].includes(d.type)) return;
            const center = { x: o.left, y: o.top };
            const loc = nearestCallout(center.x, center.y);
            if (d.type === 'agent') {
              const a = state.agents.find(x => x.uuid === d.agentId);
              if (a) objects.push({ type: 'agent', name: nameOf(a), location: loc, num: d.num });
            } else if (d.type === 'ability') {
              const a = state.agents.find(x => x.uuid === d.agentId);
              const ab = a && a.abilities && a.abilities.find(b => b.slot === d.abilitySlot);
              if (a && ab) objects.push({ type: 'ability', agent: nameOf(a), ability: nameOf(ab), location: loc });
            } else if (d.type === 'weapon') {
              const w = state.weapons.find(x => x.uuid === d.weaponId);
              if (w) objects.push({ type: 'weapon', name: nameOf(w), location: loc });
            } else if (d.type === 'arrow') {
              objects.push({ type: 'arrow', near: loc });
            } else if (d.type === 'text') {
              objects.push({ type: 'text', text: (o._objects && o._objects[0] && o._objects[0].text) || o.text || '', location: loc });
            } else if (d.type === 'marker') {
              objects.push({ type: 'marker', label: d.markerLabel || '', location: loc });
            }
          });
        }
        return {
          ok: true,
          map: ctx.mapName,
          current_round_index: state.currentRoundIndex || 0,
          current_round_name: (state.rounds && state.rounds[state.currentRoundIndex]?.name) || '',
          total_rounds: (state.rounds || []).length,
          rounds: (state.rounds || []).map((r, i) => ({ index: i, name: r.name || `第 ${i+1} 步`, current: i === state.currentRoundIndex })),
          canvas_objects: objects,
          message: `${ctx.summary} · ${objects.length} 对象`,
        };
      }
      case 'clear_canvas': {
        canvas.getObjects().slice().forEach(o => {
          if (!o.data || !['callout','trail','align-guide','label'].includes(o.data.type)) {
            canvas.remove(o);
          }
        });
        canvas.requestRenderAll();
        return { ok: true, message: '已清空画板' };
      }
      case 'toggle_callouts': {
        state.calloutsVisible = args.visible !== false;
        canvas.getObjects().forEach(o => {
          if (o.data && o.data.type === 'callout') o.set('visible', state.calloutsVisible);
        });
        canvas.requestRenderAll();
        // 同步 UI toggle 按钮
        const btn = document.getElementById('toggleCallouts');
        if (btn) btn.classList.toggle('active', state.calloutsVisible);
        return { ok: true, message: `Callouts ${state.calloutsVisible ? '显示' : '隐藏'}` };
      }
      case 'undo_last': {
        if (typeof undo === 'function') {
          undo();
          return { ok: true, message: '已撤销最后一步' };
        }
        return { ok: false, error: 'undo 不可用' };
      }
      case 'redo_last': {
        if (typeof redo === 'function') {
          redo();
          return { ok: true, message: '已重做' };
        }
        return { ok: false, error: 'redo 不可用' };
      }
      default:
        return { ok: false, error: `Unknown tool: ${name}` };
    }
  } catch (e) {
    console.error('tool error', name, e);
    return { ok: false, error: e.message || String(e) };
  }
}

// ====== v89 💬 浮动 AI 教练(全局 fab + chat panel,核心入口)======
// v93 🎙 语音输入(Web Speech API,中文识别)
let _voiceRecognition = null;
let _voiceListening = false;

function setupVoiceInput() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const micBtn = document.getElementById('aipMicBtn');
  const input = document.getElementById('aipInput');
  if (!micBtn || !input) return;
  if (!SR) {
    micBtn.disabled = true;
    micBtn.title = '当前浏览器不支持语音识别（推荐 Chrome / Edge）';
    micBtn.style.opacity = '0.4';
    return;
  }
  micBtn.addEventListener('click', () => {
    if (_voiceListening) {
      stopVoiceInput();
    } else {
      startVoiceInput();
    }
  });
}

function startVoiceInput() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR || _voiceListening) return;
  const input = document.getElementById('aipInput');
  const micBtn = document.getElementById('aipMicBtn');
  if (!input || !micBtn) return;
  try {
    _voiceRecognition = new SR();
  } catch (e) {
    showToast('语音识别初始化失败：' + e.message);
    return;
  }
  _voiceRecognition.lang = 'zh-CN';
  _voiceRecognition.interimResults = true;
  _voiceRecognition.continuous = true;
  _voiceRecognition.maxAlternatives = 1;

  const baseValue = input.value;
  let finalText = '';

  _voiceRecognition.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += r[0].transcript;
      else interim += r[0].transcript;
    }
    input.value = (baseValue ? baseValue + ' ' : '') + finalText + interim;
    input.dispatchEvent(new Event('input'));
  };
  _voiceRecognition.onerror = (e) => {
    const errMsg = {
      'no-speech': '没听到声音，再试试',
      'not-allowed': '麦克风没授权，在浏览器地址栏左边的小图标里允许一下',
      'aborted': '',  // 用户主动取消,不弹 toast
      'audio-capture': '麦克风设备问题',
      'network': '网络错误',
    }[e.error] || `识别错误：${e.error}`;
    if (errMsg) showToast(errMsg);
    stopVoiceInput();
  };
  _voiceRecognition.onend = () => {
    _voiceListening = false;
    micBtn.classList.remove('listening');
    setBtn(micBtn, 'mic');
    // 如果有最终识别结果且用户没自己清空,自动发送
    if (finalText.trim() && input.value.trim()) {
      // 不自动发,让用户决定是否再编辑(老司机习惯)— 只 focus
      input.focus();
    }
  };

  try {
    _voiceRecognition.start();
    _voiceListening = true;
    micBtn.classList.add('listening');
    setBtn(micBtn, 'stop');
    micBtn.title = '点击停止录音';
    showToast('听着呢，说中文就行');
  } catch (e) {
    showToast('启动失败：' + e.message);
    _voiceListening = false;
  }
}

function stopVoiceInput() {
  if (_voiceRecognition && _voiceListening) {
    try { _voiceRecognition.stop(); } catch {}
  }
  _voiceListening = false;
  const micBtn = document.getElementById('aipMicBtn');
  if (micBtn) {
    micBtn.classList.remove('listening');
    setBtn(micBtn, 'mic');
    micBtn.title = '语音输入（中文）';
  }
}

function setupFloatingAi() {
  const fab = document.getElementById('aiFab');
  const panel = document.getElementById('aiFloatingPanel');
  if (!fab || !panel) return;
  // 嵌入模式不显示
  if (document.documentElement.getAttribute('data-embed') === '1') {
    fab.classList.add('hidden');
    return;
  }

  const closeBtn = document.getElementById('aipCloseBtn');
  const settingsBtn = document.getElementById('aipSettingsBtn');
  const openFullBtn = document.getElementById('aipOpenFull');
  const sendBtn = document.getElementById('aipSendBtn');
  const input = document.getElementById('aipInput');
  const apiInput = document.getElementById('aipApiKey');
  const modelSel = document.getElementById('aipModel');
  const groundingChk = document.getElementById('aipGrounding');
  const providerSel = document.getElementById('aipProvider');
  const groundingLabel = document.getElementById('aipGroundingLabel');
  const keyHelp = document.getElementById('aipKeyHelp');

  const baseInput = document.getElementById('aipBaseUrl');
  const customModelInput = document.getElementById('aipCustomModel');
  const userPrefsInput = document.getElementById('aipUserPrefs');
  if (userPrefsInput) {
    userPrefsInput.value = localStorage.getItem('valoplant_user_prefs') || '';
    userPrefsInput.addEventListener('input', () => {
      localStorage.setItem('valoplant_user_prefs', userPrefsInput.value.trim());
    });
  }
  // v94: provider 切换刷新 key/model UI
  function reloadProviderUI() {
    const p = getCurrentProvider();
    if (providerSel) providerSel.value = p;
    // 填模型列表
    const models = PROVIDER_MODELS[p] || [];
    modelSel.innerHTML = models.map(m => `<option value="${m.value}">${m.label}</option>`).join('');
    modelSel.value = getProviderModel(p);
    // 填 key
    apiInput.value = getProviderKey(p);
    apiInput.placeholder = `${PROVIDER_LABELS[p]} API key`;
    // v95: 自定义 endpoint + model
    if (baseInput) {
      baseInput.value = localStorage.getItem(AI_PROVIDER_BASES[p]) || '';
      baseInput.placeholder = `留空=${PROVIDER_DEFAULT_BASE[p]}；例 https://api.aipaibox.com`;
    }
    if (customModelInput) {
      customModelInput.value = localStorage.getItem(`valoplant_${p}_custom_model`) || '';
    }
    // grounding 只对 Gemini 显示
    if (groundingLabel) groundingLabel.style.display = (p === 'gemini') ? '' : 'none';
    // key 申请链接
    const linkMap = {
      gemini: 'https://aistudio.google.com/app/apikey',
      openai: 'https://platform.openai.com/api-keys',
      anthropic: 'https://console.anthropic.com/settings/keys',
    };
    if (keyHelp) keyHelp.innerHTML = `没有 ${PROVIDER_LABELS[p]} key？<a href="${linkMap[p]}" target="_blank" rel="noopener">去申请</a>。数据不出本机，只和 AI 厂商通信`;
    updateAipStatusTag();
  }

  // 同步 localStorage 设置
  groundingChk.checked = isGroundingOn();
  reloadProviderUI();

  apiInput.addEventListener('input', () => {
    const p = getCurrentProvider();
    localStorage.setItem(AI_PROVIDER_KEYS[p] || AI_KEY_KEY, apiInput.value.trim());
    updateAipStatusTag();
  });
  modelSel.addEventListener('change', () => {
    const p = getCurrentProvider();
    localStorage.setItem(AI_PROVIDER_MODELS[p] || AI_MODEL_KEY, modelSel.value);
    updateAipStatusTag();
  });
  if (providerSel) providerSel.addEventListener('change', () => {
    localStorage.setItem(AI_PROVIDER_KEY, providerSel.value);
    reloadProviderUI();
  });
  // v95: 自定义 endpoint + 自定义 model
  if (baseInput) baseInput.addEventListener('input', () => {
    const p = getCurrentProvider();
    const v = baseInput.value.trim().replace(/\/$/, '');  // strip 尾部 /
    if (v) localStorage.setItem(AI_PROVIDER_BASES[p], v);
    else localStorage.removeItem(AI_PROVIDER_BASES[p]);
  });
  if (customModelInput) customModelInput.addEventListener('input', () => {
    const p = getCurrentProvider();
    const v = customModelInput.value.trim();
    if (v) localStorage.setItem(`valoplant_${p}_custom_model`, v);
    else localStorage.removeItem(`valoplant_${p}_custom_model`);
  });
  groundingChk.addEventListener('change', () => {
    localStorage.setItem(AI_GROUNDING_KEY, groundingChk.checked ? '1' : '0');
    updateAipStatusTag();
  });

  fab.addEventListener('click', toggleFloatingAi);
  closeBtn.addEventListener('click', closeFloatingAi);
  settingsBtn.addEventListener('click', () => {
    document.getElementById('aipSettings').classList.toggle('hidden');
  });
  openFullBtn.addEventListener('click', () => {
    closeFloatingAi();
    document.getElementById('guideBtn')?.click();
    setTimeout(() => document.querySelector('.guide-tab[data-gtab="ai"]')?.click(), 60);
  });

  sendBtn.addEventListener('click', () => sendAiMessage('aipInput'));
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendAiMessage('aipInput');
    }
  });

  // 全局快捷键 J / Esc
  document.addEventListener('keydown', e => {
    if (_isTextInputFocused(e.target)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'j' || e.key === 'J') {
      e.preventDefault();
      toggleFloatingAi();
    } else if (e.key === 'Escape' && !panel.classList.contains('hidden')) {
      closeFloatingAi();
    }
  });

  loadKnowledgeBase().then(updateAipStatusTag);
  updateAipStatusTag();
  setupVoiceInput();  // v93: 语音输入
}

function _isTextInputFocused(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

function toggleFloatingAi() {
  const panel = document.getElementById('aiFloatingPanel');
  if (!panel) return;
  if (panel.classList.contains('hidden')) openFloatingAi();
  else closeFloatingAi();
}

function openFloatingAi() {
  const panel = document.getElementById('aiFloatingPanel');
  const fab = document.getElementById('aiFab');
  if (!panel || !fab) return;
  panel.classList.remove('hidden');
  fab.classList.add('hidden');
  // 渲染历史 / welcome
  const msgs = getAiMessages();
  if (msgs.length) {
    renderAiMessages(-1, 'aipMessages');
  } else {
    renderAipWelcome();
  }
  if (!isCompact()) setTimeout(() => document.getElementById('aipInput')?.focus(), 80);   // 手机上别一打开就弹键盘
}

function closeFloatingAi() {
  document.getElementById('aiFloatingPanel')?.classList.add('hidden');
  if (document.documentElement.getAttribute('data-embed') !== '1') {
    document.getElementById('aiFab')?.classList.remove('hidden');
  }
}

function renderAipWelcome() {
  const c = document.getElementById('aipMessages');
  if (!c) return;
  const hero = { hero: true, icon: 'sparkle', title: '教我打这局', sub: '看阵容、提建议、直接改画板',
    q: '完整指导我打这局：1. 用 get_canvas_state 看现状；2. 用 analyze_team_comp 分析阵容；3. 给出可执行的改进建议（直接调工具改画板）；4. 如果战术值得，用 save_as_lineup 存进库；5. 最后 export_markdown 生成一份报告给我下载。' };
  c.innerHTML = `<div class="ai-welcome">${[hero, ...AI_STARTERS].map(aiStarterHTML).join('')}</div>`;
  c.querySelectorAll('.ai-starter').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = document.getElementById('aipInput');
      if (!input) return;
      input.value = btn.dataset.q;
      input.focus();
      sendAiMessage('aipInput');
    });
  });
}

// v193: 从 script[src] 取当前版本号(由 bump.sh 维护)— 灵感来自 Icarus 的 settings.dart APP_VERSION 暴露
function getAppVersion() {
  try {
    const scripts = document.querySelectorAll('script[src*="app.js?v="]');
    for (const s of scripts) {
      const m = s.src.match(/app\.js\?v=(\d+)/);
      if (m) return 'v' + m[1];
    }
  } catch {}
  return '';
}

function updateAipStatusTag() {
  const tag = document.getElementById('aipStatusTag');
  if (!tag) return;
  const kbCount = _knowledgeBase ? _knowledgeBase.length : '…';
  const provider = getCurrentProvider();
  const model = getProviderModel(provider);
  const isGemini = provider === 'gemini';
  const groundingOn = isGemini && isGroundingOn() && modelSupportsGrounding(model);
  // v162: 动态显示工具数
  let toolCount = 0;
  try {
    const decls = typeof getAiToolDecls === 'function' ? getAiToolDecls() : [];
    toolCount = (decls[0] && decls[0].functionDeclarations && decls[0].functionDeclarations.length) || 0;
  } catch {}
  tag.textContent = [PROVIDER_LABELS[provider], `知识库 ${kbCount}`, toolCount ? `工具 ${toolCount}` : '', groundingOn ? '联网' : '', getAppVersion()].filter(Boolean).join(' · ');
}

// v94: 统一 AI dispatcher,根据当前 provider 路由到 Gemini / OpenAI / Anthropic
async function callAiStream(systemPrompt, historyMsgs, onChunk, onGrounding, onTool) {
  const provider = getCurrentProvider();
  if (provider === 'openai') return callOpenAIStream(systemPrompt, historyMsgs, onChunk, onGrounding, onTool);
  if (provider === 'anthropic') return callAnthropicStream(systemPrompt, historyMsgs, onChunk, onGrounding, onTool);
  return callGeminiStream(systemPrompt, historyMsgs, onChunk, onGrounding, onTool);
}

// v94: OpenAI Chat Completions + tool calling + SSE 流式
async function callOpenAIStream(systemPrompt, historyMsgs, onChunk, onGrounding, onTool) {
  const apiKey = getProviderKey('openai');
  if (!apiKey) throw new Error('No OpenAI API key. 顶部设置填 OpenAI key。');
  const model = getProviderModel('openai');
  const useTools = !!onTool && !/^o1/.test(model);  // o1 不支持工具
  let messages = [{ role: 'system', content: systemPrompt }];
  historyMsgs.filter(m => m.text && m.text.trim()).forEach(m => {
    messages.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.text });
  });
  const MAX_ITER = 6;
  let iter = 0, totalCalls = 0;
  while (iter < MAX_ITER) {
    iter++;
    const body = { model, messages, stream: true, temperature: 0.7, max_tokens: 2048 };
    if (useTools) body.tools = getAiToolDecls()[0].functionDeclarations.map(f => ({
      type: 'function',
      function: { name: f.name, description: f.description, parameters: f.parameters },
    }));
    const res = await fetch(`${getProviderBase('openai')}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const errText = await res.text();
      let msg = `${res.status}`;
      try { msg = JSON.parse(errText).error?.message || msg; } catch { msg = errText.slice(0, 200); }
      throw new Error(`OpenAI: ${msg}`);
    }
    let accText = '';
    const toolCallBuf = {};
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        try {
          const j = JSON.parse(data);
          const delta = j.choices?.[0]?.delta;
          if (!delta) continue;
          if (delta.content) { accText += delta.content; onChunk(delta.content); }
          if (delta.tool_calls) {
            for (const tc of delta.tool_calls) {
              const idx = tc.index;
              if (!toolCallBuf[idx]) toolCallBuf[idx] = { id: tc.id || '', name: '', arguments: '' };
              if (tc.id) toolCallBuf[idx].id = tc.id;
              if (tc.function?.name) toolCallBuf[idx].name = tc.function.name;
              if (tc.function?.arguments) toolCallBuf[idx].arguments += tc.function.arguments;
            }
          }
        } catch {}
      }
    }
    const toolCalls = Object.values(toolCallBuf);
    if (!toolCalls.length) break;
    totalCalls += toolCalls.length;
    messages.push({
      role: 'assistant',
      content: accText || null,
      tool_calls: toolCalls.map(tc => ({
        id: tc.id, type: 'function',
        function: { name: tc.name, arguments: tc.arguments || '{}' },
      })),
    });
    for (const tc of toolCalls) {
      let parsed = {};
      try { parsed = JSON.parse(tc.arguments || '{}'); } catch {}
      if (onTool) onTool({ name: tc.name, args: parsed, status: 'pending' });
      const result = await executeAiTool(tc.name, parsed);
      if (onTool) onTool({ name: tc.name, args: parsed, result, status: result.ok ? 'ok' : 'error' });
      messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(result) });
    }
  }
  if (onGrounding) onGrounding({ groundings: [], queries: [], used: false, toolsUsed: useTools, callsExecuted: totalCalls });
}

// v94: Anthropic Claude Messages API + tool_use + SSE 流式
async function callAnthropicStream(systemPrompt, historyMsgs, onChunk, onGrounding, onTool) {
  const apiKey = getProviderKey('anthropic');
  if (!apiKey) throw new Error('No Anthropic API key. 顶部设置填 Claude key。');
  const model = getProviderModel('anthropic');
  const useTools = !!onTool;
  let messages = historyMsgs.filter(m => m.text && m.text.trim()).map(m => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: m.text,
  }));
  const MAX_ITER = 6;
  let iter = 0, totalCalls = 0;
  while (iter < MAX_ITER) {
    iter++;
    const body = { model, messages, system: systemPrompt, max_tokens: 2048, stream: true };
    if (useTools) body.tools = getAiToolDecls()[0].functionDeclarations.map(f => ({
      name: f.name,
      description: f.description,
      input_schema: f.parameters,
    }));
    const res = await fetch(`${getProviderBase('anthropic')}/v1/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const errText = await res.text();
      let msg = `${res.status}`;
      try { msg = JSON.parse(errText).error?.message || msg; } catch { msg = errText.slice(0, 200); }
      throw new Error(`Claude: ${msg}`);
    }
    let accText = '';
    const blocks = [];
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data) continue;
        try {
          const j = JSON.parse(data);
          if (j.type === 'content_block_start') {
            const blk = { ...j.content_block };
            if (blk.type === 'tool_use') blk.partial_input = '';
            if (blk.type === 'text') blk.text = blk.text || '';
            blocks[j.index] = blk;
          } else if (j.type === 'content_block_delta') {
            const blk = blocks[j.index];
            if (!blk) continue;
            const d = j.delta;
            if (d.type === 'text_delta') {
              accText += d.text;
              onChunk(d.text);
              blk.text = (blk.text || '') + d.text;
            } else if (d.type === 'input_json_delta') {
              blk.partial_input += d.partial_json;
            }
          }
        } catch {}
      }
    }
    const toolUses = blocks.filter(b => b && b.type === 'tool_use');
    if (!toolUses.length) break;
    totalCalls += toolUses.length;
    // assistant 消息
    messages.push({
      role: 'assistant',
      content: blocks.map(b => {
        if (!b) return null;
        if (b.type === 'text') return { type: 'text', text: b.text || '' };
        if (b.type === 'tool_use') {
          let input = {};
          try { input = JSON.parse(b.partial_input || '{}'); } catch {}
          return { type: 'tool_use', id: b.id, name: b.name, input };
        }
        return null;
      }).filter(Boolean),
    });
    // 执行 + tool_result
    const toolResults = [];
    for (const tu of toolUses) {
      let input = {};
      try { input = JSON.parse(tu.partial_input || '{}'); } catch {}
      if (onTool) onTool({ name: tu.name, args: input, status: 'pending' });
      const result = await executeAiTool(tu.name, input);
      if (onTool) onTool({ name: tu.name, args: input, result, status: result.ok ? 'ok' : 'error' });
      toolResults.push({ type: 'tool_result', tool_use_id: tu.id, content: JSON.stringify(result) });
    }
    messages.push({ role: 'user', content: toolResults });
  }
  if (onGrounding) onGrounding({ groundings: [], queries: [], used: false, toolsUsed: useTools, callsExecuted: totalCalls });
}

async function callGeminiStream(systemPrompt, historyMsgs, onChunk, onGrounding, onTool) {
  const apiKey = localStorage.getItem(AI_KEY_KEY);
  const model = localStorage.getItem(AI_MODEL_KEY) || 'gemini-2.0-flash-exp';
  const useGrounding = isGroundingOn() && modelSupportsGrounding(model);
  // v90: tools 自动启用(若有 onTool 回调) — 与 grounding 二选一(Gemini 当前不允许同时)
  const useTools = modelSupportsTools(model) && !!onTool;
  let contents = historyMsgs
    .filter(m => m.text && m.text.trim())
    .map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.text }],
    }));
  const groundings = [];
  const queries = [];
  const MAX_ITER = 6;
  let iter = 0;
  let totalCalls = 0;

  while (iter < MAX_ITER) {
    iter++;
    const body = {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: { temperature: 0.7, maxOutputTokens: 2048 },
    };
    if (useTools) {
      body.tools = getAiToolDecls();
    } else if (useGrounding) {
      body.tools = [{ googleSearch: {} }];
    }
    const url = `${getProviderBase('gemini')}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const errText = await res.text();
      let msg = `${res.status}`;
      try { msg = JSON.parse(errText).error?.message || msg; } catch { msg = errText.slice(0, 200); }
      throw new Error(`Gemini API: ${msg}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let accText = '';
    const functionCalls = [];
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data) continue;
        try {
          const j = JSON.parse(data);
          const cand = j.candidates?.[0];
          const parts = cand?.content?.parts || [];
          for (const p of parts) {
            if (p.text) { accText += p.text; onChunk(p.text); }
            if (p.functionCall) functionCalls.push(p.functionCall);
          }
          const gm = cand?.groundingMetadata;
          if (gm) {
            (gm.webSearchQueries || []).forEach(q => { if (!queries.includes(q)) queries.push(q); });
            (gm.groundingChunks || []).forEach(gc => {
              const w = gc.web;
              if (w && w.uri && !groundings.some(g => g.uri === w.uri)) {
                groundings.push({ uri: w.uri, title: w.title || w.uri });
              }
            });
          }
        } catch {}
      }
    }

    // 没有 function calls,本轮结束
    if (!functionCalls.length) break;
    totalCalls += functionCalls.length;

    // 把 model 本轮内容回写 contents(text + functionCall parts)
    const modelParts = [];
    if (accText) modelParts.push({ text: accText });
    for (const fc of functionCalls) modelParts.push({ functionCall: fc });
    contents.push({ role: 'model', parts: modelParts });

    // 执行所有 function calls
    const responseParts = [];
    for (const fc of functionCalls) {
      if (onTool) onTool({ name: fc.name, args: fc.args || {}, status: 'pending' });
      const result = await executeAiTool(fc.name, fc.args);
      if (onTool) onTool({ name: fc.name, args: fc.args || {}, result, status: result.ok ? 'ok' : 'error' });
      responseParts.push({ functionResponse: { name: fc.name, response: result } });
    }
    // v92: 如果 request_screenshot 被调用,把 canvas 截图作为 image part 一并注入
    if (_pendingScreenshot) {
      responseParts.push({ inlineData: { mimeType: 'image/jpeg', data: _pendingScreenshot } });
      _pendingScreenshot = null;
    }
    contents.push({ role: 'user', parts: responseParts });
  }

  if (onGrounding) onGrounding({ groundings, queries, used: useGrounding && !useTools, toolsUsed: useTools, callsExecuted: totalCalls });
}

let _guideMapId = null;
function renderGuideCallouts(c, search) {
  if (!_guideMapId && state.maps.length) _guideMapId = state.maps[0].uuid;
  const map = state.maps.find(m => m.uuid === _guideMapId);
  const zones = { A: 'A 区', B: 'B 区', C: 'C 区', Mid: '中路', 'Attacker Side': '进攻方', 'Defender Side': '防守方' };
  const list = ((map && map.callouts) || []).filter(cl => cl.regionName && cl.location).map(cl => {
    const [x, y] = calloutNorm(map, cl), zone = cl.superRegionName || '';
    const tr = s => { const zh = translateCallout(s); return zh === '（尚无标准译名）' ? '' : zh; };
    // 有些只在带区名时才有译法(「A Main」→「A 主道」),翻完再把区名去掉
    return { x, y, zone, en: cl.regionName, zh: tr(cl.regionName) || tr(`${zone} ${cl.regionName}`).replace(/^([ABC]|中路) ?/, ''), full: cl.regionName + (cl.superRegionName ? ' ' + cl.superRegionName : '') };
  }).filter(o => !search || [o.en, o.zh, o.zone].join(' ').toLowerCase().includes(search));
  const groups = Object.keys(zones).map(z => [z, list.filter(o => o.zone === z)]).filter(([, l]) => l.length);
  const chips = state.maps.filter(m => !m.isCustom && (m.callouts || []).length).map(m => `<button class="chip guide-map-chip ${m.uuid === _guideMapId ? 'active' : ''}" data-mapid="${m.uuid}">${escapeHTML(nameOf(m))}</button>`).join('');
  c.innerHTML = `
    <h4>地图报点</h4>
    <p>英文是官方名，中文是国服和社区常用的叫法。指到哪个，图上亮哪个。</p>
    <div class="chips">${chips}</div>
    ${list.length ? `<div class="co-wrap">
      <div class="co-map"><img src="${mapImg(map)}" alt="">${list.map((o, i) => `<i data-i="${i}" style="left:${(o.x * 100).toFixed(1)}%;top:${(o.y * 100).toFixed(1)}%"><b>${escapeHTML(o.zh || o.en)}</b></i>`).join('')}</div>
      <div class="co-list">${groups.map(([z, l]) => `<h5>${zones[z]}</h5>${l.map(o => `<div class="guide-callout-item" data-i="${list.indexOf(o)}">${speakBtn(o.full)}<b>${escapeHTML(o.zh || o.en)}</b><span>${escapeHTML(o.zh ? o.en : '')}</span></div>`).join('')}`).join('')}</div>
    </div>` : '<div class="guide-empty">没找到匹配的报点</div>'}`;
  c.querySelectorAll('.guide-map-chip').forEach(b => b.addEventListener('click', () => { _guideMapId = b.dataset.mapid; renderGuideTab('callouts', search); }));
  const light = e => { const el = e.target.closest('[data-i]'); c.querySelectorAll('.co-map .on, .co-list .on').forEach(x => x.classList.remove('on')); if (el) c.querySelectorAll(`[data-i="${el.dataset.i}"]`).forEach(x => x.classList.add('on')); };
  const wrap = c.querySelector('.co-wrap');
  if (wrap) { wrap.addEventListener('pointerover', light); wrap.addEventListener('click', light); }
}

// 报点英文 → 中文俗称字典(国服 + 社区常用叫法,~150 词)
const CALLOUT_ZH_MAP = {
  // ---- 包点 / 出生 ----
  'A Site': 'A 包点', 'B Site': 'B 包点', 'C Site': 'C 包点',
  'Site': '包点', 'Bombsite': '包点',
  'A Default': 'A 默认下包', 'B Default': 'B 默认下包', 'C Default': 'C 默认下包',
  'A Backsite': 'A 后包', 'B Backsite': 'B 后包', 'Backsite': '后包',
  'Spawn': '出生点', 'A Spawn': 'A 出生点', 'B Spawn': 'B 出生点',
  'Defender Spawn': '防守方出生', 'Attacker Spawn': '进攻方出生',
  'Defender Side': '防守半场', 'Attacker Side': '进攻半场',

  // ---- 主道 / 副道 ----
  'A Main': 'A 主道', 'B Main': 'B 主道', 'C Main': 'C 主道',
  'A Long': 'A 长', 'B Long': 'B 长', 'A Short': 'A 短', 'B Short': 'B 短',
  'Long': '长道', 'Short': '短道',
  'A Lobby': 'A 大厅', 'B Lobby': 'B 大厅', 'Lobby': '大厅',
  'A Hall': 'A 走廊', 'B Hall': 'B 走廊', 'Hall': '走廊',
  'A Link': 'A 连接', 'B Link': 'B 连接', 'Link': '连接',
  'A Connector': 'A 连接', 'B Connector': 'B 连接', 'Connector': '连接',
  'A Tower': 'A 塔', 'B Tower': 'B 塔', 'Tower': '塔',
  'A Lounge': 'A 休息室', 'B Lounge': 'B 休息室', 'Lounge': '休息室',
  'A Lane': 'A 小道', 'B Lane': 'B 小道', 'Lane': '小道',
  'A Tube': 'A 管道', 'B Tube': 'B 管道', 'Tube': '管道', 'Tubes': '管道',
  'A Ramp': 'A 坡', 'B Ramp': 'B 坡', 'Ramp': '坡道',
  'A Stairs': 'A 楼梯', 'B Stairs': 'B 楼梯', 'Stairs': '楼梯',

  // ---- 中路 ----
  'Mid': '中路', 'Middle': '中路', 'Middle Ground': '中路平台',
  'Top Mid': '中上', 'Bottom Mid': '中下', 'Mid Top': '中上', 'Mid Bottom': '中下',
  'Mid Mail': '中邮件箱', 'Mail': '邮件箱',
  'Mid Window': '中窗', 'Mid Doors': '中门',
  'Mid Pizza': '中披萨', 'Pizza': '披萨', 'Mid Boba': '中珍奶',
  'Mid Courtyard': '中庭', 'Mid Cubby': '中藏点',
  'Catwalk': '猫道', 'Cat': '猫道',

  // ---- 高低位 ----
  'Heaven': '天堂', 'Hell': '地狱', 'Heaven Long': '天堂长道',
  'A Heaven': 'A 天堂', 'B Heaven': 'B 天堂',
  'Top': '上层', 'Bottom': '下层', 'Upper': '上层', 'Lower': '下层',
  'Front': '前', 'Back': '后', 'Left': '左', 'Right': '右',

  // ---- Bind 标志报点 ----
  'Hookah': '水烟', 'Hookah Room': '水烟房',
  'Triple': '三连箱', 'Triple Box': '三连箱', 'Triples': '三连箱',
  'A Bath': 'A 浴室', 'B Bath': 'B 浴室', 'Bath': '浴室', 'Bathroom': '浴室',
  'Teleporter': '传送门', 'Teleport': '传送门', 'TP': '传送门',
  'A Teleporter': 'A 传送门', 'B Teleporter': 'B 传送门',
  'U Hall': 'U 形走廊', 'U-Hall': 'U 形走廊',
  'Pyramids': '金字塔', 'Pyramid': '金字塔',
  'Truck': '卡车', 'Elbow': '弯角',

  // ---- Ascent / Haven / Lotus 等高频 ----
  'Showers': '淋浴间', 'A Rafters': 'A 屋顶', 'Rafters': '屋顶',
  'Garage': '车库', 'A Garage': 'A 车库', 'B Garage': 'B 车库',
  'Garden': '花园', 'Yard': '院子', 'Courtyard': '中庭',
  'Window': '窗', 'Vent': '通风口', 'Vents': '通风口',
  'Lamps': '灯笼', 'Lamp': '灯笼',
  'Plaza': '广场', 'Market': '市场',
  'Generator': '发电机', 'Drop': '跳点', 'Pit': '坑位',
  'Tree': '大树', 'Trees': '大树', 'Logs': '木堆',
  'Snake': '蛇道', 'Hookah Tunnel': '水烟管',
  'A Box': 'A 箱', 'B Box': 'B 箱', 'Box': '箱', 'Crate': '箱子',
  'Stack': '叠箱', 'Boxes': '箱区',
  'Door': '门', 'Doors': '门', 'A Door': 'A 门', 'B Door': 'B 门',
  'Boathouse': '船房', 'Boat': '船',
  'Pillar': '柱子', 'Pillars': '柱子',
  'Ropes': '绳索', 'Rope': '绳索', 'Zipline': '索道',
  'Drop Down': '跳点', 'Drop Site': '跳点',
  'Sewers': '下水道', 'Sewer': '下水道',
  'Construction': '建筑区',
  'Catwalk Top': '猫道上层', 'Catwalk Bottom': '猫道下层',
  'Mid Connector': '中连接', 'A Connector': 'A 连接', 'B Connector': 'B 连接',
  'Common': '通用区', 'Common Box': '通用箱区',
};
function translateCallout(en) {
  if (!en) return '';
  if (CALLOUT_ZH_MAP[en]) return CALLOUT_ZH_MAP[en];
  // 不区分大小写匹配
  const ci = Object.keys(CALLOUT_ZH_MAP).find(k => k.toLowerCase() === en.toLowerCase());
  if (ci) return CALLOUT_ZH_MAP[ci];
  // 单词级翻译兜底:能翻多少翻多少
  const words = en.split(/\s+/);
  const tr = words.map(w => {
    const lo = w.replace(/[^A-Za-z]/g, '');
    // 词典优先,再不区分大小写
    if (CALLOUT_ZH_MAP[lo]) return CALLOUT_ZH_MAP[lo];
    const ciw = Object.keys(CALLOUT_ZH_MAP).find(k => k.toLowerCase() === lo.toLowerCase());
    return ciw ? CALLOUT_ZH_MAP[ciw] : w;
  }).join(' ');
  // 一个词都翻不出、或者只翻出一半(「船 House」)的,都算没有译名,界面上直接用原名
  return tr === en || /[A-Za-z]{2}/.test(tr) ? '（尚无标准译名）' : tr;
}

let _guideAgentId = null;
function renderGuideAgents(c, search) {
  const agents = state.agents.filter(a => {
    if (!search) return true;
    return nameOf(a).toLowerCase().includes(search) ||
           (a.displayName || '').toLowerCase().includes(search) ||
           roleOf(a).toLowerCase().includes(search);
  });
  if (!_guideAgentId && agents.length) _guideAgentId = agents[0].uuid;
  const gridHTML = `<div class="guide-agent-grid">` + agents.map(a =>
    `<button type="button" class="guide-agent-chip ${a.uuid === _guideAgentId ? 'active' : ''}" data-aid="${a.uuid}" style="--rc:${roleColor(a)}"><img src="${agentIconURL(a)}" alt=""><span>${escapeHTML(nameOf(a))}</span></button>`
  ).join('') + `</div>`;
  const ag = agents.find(a => a.uuid === _guideAgentId) || agents[0];
  let detailHTML = '<div class="guide-empty">没找到这个特工</div>';
  if (ag) {
    detailHTML = `
      <div class="ga-head" style="--rc:${roleColor(ag)}">
        <img src="${agentIconURL(ag)}" alt="">
        <div><h5>${escapeHTML(nameOf(ag))}<span>${ag.displayName !== nameOf(ag) ? escapeHTML(ag.displayName) : ''}</span>${speakBtn(ag.displayName, '听 ' + ag.displayName + ' 怎么读')}</h5><small>${escapeHTML(roleLabel(ag))}</small><p>${escapeHTML(descOf(ag))}</p></div>
      </div>
      ${(ag.abilities || []).filter(b => b.displayIcon).map(ab => `<div class="guide-ability-row" style="--rc:${roleColor(ag)}">
          <span class="ga-icon"><img src="${abilityIconURL(ag, ab)}" alt=""><kbd>${ABILITY_KEY[ab.slot] || '被动'}</kbd></span>
          <div><h6>${escapeHTML(nameOf(ab))}${speakBtn(ab.displayName)}</h6>
            <p>${escapeHTML(descOf(ab) || '官方没给说明')}</p>
            <p class="gab-tip">${escapeHTML(abilityTip(ag.displayName, ab.displayName))}</p></div>
        </div>`).join('')}`;
  }
  c.innerHTML = `<h4>特工技能</h4>${gridHTML}${detailHTML}`;
  c.querySelectorAll('.guide-agent-chip').forEach(b => {
    b.addEventListener('click', () => {
      _guideAgentId = b.dataset.aid;
      const top = c.scrollTop;
      renderGuideTab('agents', search);
      c.scrollTop = top;
    });
  });
}

// 国服(完美世界)特工译名 — 从 valorant-api ?language=zh-CN 按 uuid 配对核对
// 数据源: curl 'valorant-api.com/v1/agents?language=zh-CN&isPlayableCharacter=true'
const AGENT_ZH = {
  // 决斗 (Duelist)
  jett: '捷风', reyna: '芮娜', phoenix: '不死鸟', raze: '雷兹',
  yoru: '夜露', neon: '霓虹', iso: '壹决', waylay: '幻棱',
  // 先锋 (Initiator)
  sova: '猎枭', skye: '斯凯', breach: '铁臂',
  'kay/o': 'K/O', kayo: 'K/O', fade: '黑梦',
  gekko: '盖可', tejo: '钛狐',
  // 哨位 (Sentinel)
  sage: '贤者', cypher: '零', killjoy: '奇乐',
  chamber: '尚勃勒', deadlock: '钢锁', vyse: '维斯', veto: '禁灭', hush: '遐思',
  // 控场 (Controller)
  brimstone: '炼狱', omen: '幽影', viper: '蝰蛇', astra: '星礈',
  harbor: '海神', clove: '暮蝶', miks: '迷核',
};
function agentZh(en) {
  if (!en) return en;
  const k = String(en).toLowerCase();
  return AGENT_ZH[k] || en;
}

// 针对常见技能名的实战 tips(关键词模糊匹配,英文 ability name)
function abilityTip(agentName, abilityName) {
  const a = (agentName || '').toLowerCase();
  const n = (abilityName || '').toLowerCase();
  // 通用模式优先(技能名国服叫法自动从 valorant-api fetch,tips 用通俗中文)
  if (/sky\s*smoke/.test(n)) return '三烟分割视野，提前烟好进攻路径，留 1 颗保 retake；炼狱（Brimstone）的烟大且时间长';
  if (/dark\s*cover/.test(n)) return '幽影（Omen）远程烟，可贴墙烟 + 提前预判 timing，100 钱 1 烟，经济局可放弃';
  if (/recon\s*bolt/.test(n)) return '猎枭（Sova）的弓箭弹一下扫一次，共扫 2 次；站高处弹角度；受身躲 1 秒就过';
  if (/trapwire|trip\s*wire/.test(n)) return '零（Cypher）的蛛丝陷阱布在 retake 路线上；贴脚踝 / 视野盲区效果最好';
  if (/turret/.test(n))     return '奇乐（Killjoy）的炮塔视野 180°，放在能 cover 进攻线的位置，1 秒触发警报';
  if (/wall|barrier/.test(n) || /toxic\s*screen/.test(n) || /tide/.test(n)) return '墙体可分割视野，但不挡子弹（贤者 Sage 的 Barrier 挡子弹除外）；计划好穿透角度';
  if (/blaze/.test(n))      return '不死鸟（Phoenix）火墙挡视野 + 持续掉血，迫使对手暴露走位';
  if (/flash|paranoia/.test(n)) return '闪光在 90° 内全屏白；Paranoia 是震慑弹（穿墙），要么背身躲，要么贴墙避免';
  if (/curveball/.test(n)) return '不死鸟（Phoenix）的弯曲闪光，绕角度 flash；按 Q 起手再按左键 / 右键控制弯度';
  if (/snake\s*bite|incendiary|molly|fault|aftershock|hot\s*hands|napalm/.test(n)) return '燃烧弹 / 火分子清角 + 阻断 retake；扔在常见点位逼对手出来';
  if (/blade\s*storm/.test(n)) return '捷风（Jett）大招"刀刃风暴"，左键单发右键全扔；爆头一刀，命中拿钱续航';
  if (/showstopper|run\s*it\s*back/.test(n)) return '雷兹（Raze）的大招"演艺终了"，直接秒杀；喷射跳 + wallbounce 是骚操作';
  if (/from\s*the\s*shadows|reverberation/.test(n)) return '幽影（Omen）大招"暗影一掠"，可换位 / 偷袭 / 抓包，移动时被打死无敌';
  if (/orbital\s*strike/.test(n)) return '炼狱（Brimstone）大招激光炮，大范围伤害，封 retake / 收尾';
  if (/cosmic\s*divide/.test(n)) return '星礈（Astra）大招"宇宙分隔"，穿透墙；挡音 + 视野不挡技能 / 烟';
  if (/seekers/.test(n)) return '斯凯（Skye）大招"找寻者"，3 个小兽追敌致盲；开后第一时间退守包点收线';
  if (/lockdown/.test(n)) return '奇乐（Killjoy）大招"全境封锁"，12 秒后致残全屏；打开后立刻保护否则被打掉';
  if (/null\s*cmd|drone|owl/.test(n)) return '无人机 / 猫头鹰扫点，前期信息源；被打掉损失大，注意护好';
  if (/devour|empress|leer/.test(n)) return '芮娜（Reyna）杀人后吃灵魂回血或 Dismiss 隐身位移；残局 carry 王';
  // agent 兜底 tips(用国服中文名)
  if (a === 'jett')    return '捷风技能联动：Q（冲风）垂直起跳 + E（顺风）蓄力后水平冲刺；留至少一段位移保 retake / 跳点出枪';
  if (a === 'reyna')   return '芮娜：杀人后立刻 Devour（吞噬灵魂回血）或 Dismiss（隐身位移 + 大招期间无敌）；进攻型决斗位，残局 carry 王';
  if (a === 'phoenix') return '不死鸟：火墙 + 闪光主动开门；大招"涅槃重生"进站后死亡会复活回原地（但 spike 不会跟着复活）';
  if (a === 'omen')    return '幽影：远程烟 + 闪光 + 短距传送 + 大招长距传送；可以隐身传送到对方家偷袭';
  if (a === 'sage')    return '贤者：回血 + 复活 + 升墙 + 慢域；墙可以挡子弹堵口，关键回合的 retake 救命';
  if (a === 'cypher')  return '零：蛛丝 + 笼子 + 监控相机 + 大招扫位置；架点防守王，被踢相机就出报点';
  if (a === 'killjoy') return '奇乐：炮塔 + 警报 + 火分子 + 大招封锁；打点防守 + 持续骚扰，要注意保护放置物';
  if (a === 'sova')    return '猎枭：弓箭探测 + 锁定箭 + 无人机 + 大招激光；前期信息王，弓箭弹一下可扫全包点';
  if (a === 'raze')    return '雷兹：燃烧弹 + 卫星炸弹 + 喷射靴 + 大招火箭弹；喷射跳 wallbounce 是骚操作';
  if (a === 'breach')  return '铁臂：震慑弹 + 速度突袭 + 闪光 + 大招；全屏穿墙类技能，配合 entry 起手必爆';
  if (a === 'viper')   return '蝰蛇：毒墙 + 毒烟 + 火坑 + 大招毒云；烟雾消耗续航，管理 fuel 是核心';
  if (a === 'brimstone') return '炼狱：三烟 + 火分子 + 速度增益 + 大招激光炮；最稳定的控场，适合新手控场入门';
  if (a === 'astra')   return '星礈：5 个星形 + 烟 / 吸引 / 击退 + 大招分割墙；高自由度但需要预判摆放';
  if (a === 'harbor')  return '海神：水墙 + 圆烟 + 移动烟柱 + 大招水池；唯一可以"动起来"的烟雾控场';
  if (a === 'skye')    return '斯凯：小兽探测 + 闪光鸟 + 治疗 + 大招找寻者；前期信息 + 团队治疗一肩挑';
  if (a === 'kayo' || a === 'kay/o') return 'K/O:震慑刀 + 闪光 + 锁定弹 + 大招；唯一可以"压制"敌方技能的角色';
  if (a === 'fade')    return '黑梦：恐惧追踪 + 噩梦囚禁 + 探测眼 + 大招；猎枭后的新一代信息位';
  if (a === 'gekko')   return '盖可：三种小宠物（闪光 / 控制 / 探测）+ 大招包；宠物可以回收续用，经济友好';
  if (a === 'neon')    return '霓虹：电墙 + 短闪 + 冲刺 + 大招电锯；高速决斗位，移速 + 滑铲射击是核心';
  if (a === 'yoru')    return '夜露：假脚步 + 闪光 + 标记瞬移 + 大招隐身潜行；心理战决斗位，迷惑技能多';
  if (a === 'deadlock') return '钢锁：声波感测 + 屏障网 + 蛛丝绊倒 + 大招擒拿；站点防守新选择';
  if (a === 'chamber') return '尚勃勒（Chamber）：传送锚点 + 陷阱 + 强力手枪 + 大招大狙；经济友好的狙击型哨位';
  if (a === 'iso')     return '壹决：护盾（挡 1 发） + 弱化 + 墙 + 大招 1v1 决斗场；反职业玩法专家';
  if (a === 'clove')   return '暮蝶：烟雾 + 加速 + 偷生 + 大招死后控烟；死后还能放烟的奇特控场';
  if (a === 'tejo')    return '钛狐：火力支援 + 锁定 + 巡航导弹 + 大招导弹齐射；新先锋，远程压制能力强';
  if (a === 'vyse')    return '维斯：藤蔓陷阱 + 武器锁 + 围墙 + 大招视野屏障；新哨位，反进攻技能多';
  if (a === 'tomoe')   return '黑梦：阴影位移 + 暗影标记 + 控制烟 + 大招；新先锋，适合 lurk 套路';
  if (a === 'waylay')  return '幻棱：光跃位移 + 减速 + 全屏闪 + 大招；新决斗位，远程位移能力强';
  if (a === 'veto')    return '禁灭：陷阱 + 屏障 + 反制 + 大招；最新哨位，反进攻型技能套件';
  if (a === 'miks')    return '迷核：控场新成员，烟雾 + 视野屏障型技能；具体玩法看官方教学';
  return '查看官方描述，实战多看 Pro 直播 / 教学视频';
}

function renderGuideWeapons(c, search) {
  const wpns = state.weapons.filter(w => !search || (w.displayName + ' ' + nameOf(w)).toLowerCase().includes(search));
  // 数据里的分类写作 EEquippableCategory::Sidearm,说明表里少一个 E;以前直接拿去查,一直查不到,显示的是英文、说明也没出来
  const groups = {};
  wpns.forEach(w => { const cat = String(w.category || '').replace(/^E(?=Equippable)/, ''); (groups[cat] || (groups[cat] = [])).push(w); });
  const num = v => v == null ? '—' : String(v);
  const tables = Object.keys(WEAPON_CATEGORY_GUIDE).filter(cat => groups[cat]).map(cat => {
    const meta = WEAPON_CATEGORY_GUIDE[cat];
    const rows = groups[cat].sort((a, b) => ((a.shopData || {}).cost || 0) - ((b.shopData || {}).cost || 0)).map(w => {
      const s = w.weaponStats || {}, dr = (s.damageRanges || [])[0] || {};
      return `<tr><td class="gw-name"><img src="${ASSETS}/weapons/${SAFE(w.displayName)}.png" alt="" loading="lazy"><b>${escapeHTML(nameOf(w))}</b>${speakBtn(w.displayName)}</td><td>${w.shopData ? w.shopData.cost : '免费'}</td><td>${num(s.magazineSize)}</td><td>${num(s.fireRate)}</td><td>${num(dr.headDamage && Math.round(dr.headDamage))}</td></tr>`;
    }).join('');
    return `<h5>${escapeHTML(meta.zh)}</h5><p>${escapeHTML(meta.desc)}</p>
      <table class="gw-table"><thead><tr><th>武器</th><th>价格</th><th>弹夹</th><th>射速</th><th>头部伤害</th></tr></thead><tbody>${rows}</tbody></table>`;
  }).join('');
  c.innerHTML = `
    <h4>武器经济</h4>
    <p>每半场起手 800 钱，杀人和下包都加钱，身上现金封顶 9000，回合开始有 12 秒购枪时间。买什么看上局结果和队伍信号：全员买，还是全员省。</p>
    <div class="buy-grid">
      ${[['手枪局', '每半场第 1 回合', '每人 800。多数选鬼魅（500）或正义（800）加轻甲（400），道具留 1 个最关键的'],
         ['奖励局 Bonus', '手枪局赢后第 2 回合', '对面没钱。你们打 anti-eco（骇灵 / 步枪压制），别白送'],
         ['全枪局 Full buy', '每人 3900 以上', '狂徒或幻影（2900）+ 重甲（1000）+ 全道具'],
         ['经济局 Eco', '省钱给下一局', '0 道具，买把鬼魅 / 短炮就行'],
         ['强买 Force', '钱不够也硬买', '通常 SMG / 短炮 + 轻甲 + 1–2 个关键道具'],
         ['存枪 Save', '残局打不赢', '直接退出包点藏起来，把枪带过下回合']].map(([a, b, d]) => `<div><b>${a}</b><small>${b}</small><p>${d}</p></div>`).join('')}
    </div>
    ${tables || '<div class="guide-empty">没找到匹配的武器</div>'}`;
}

function renderGuideRanks(c, search) {
  const filtered = RANKS_DATA.filter(r => !search ||
    r.name.toLowerCase().includes(search) || r.en.toLowerCase().includes(search));
  c.innerHTML = `
    <h4>段位排位</h4>
    <p>9 个大段，每段 3 小段（源能战魂除外）。上分靠三样：稳定的枪法、和队友沟通、经济意识。</p>
    <h5>人数占比（2025 期参考）</h5>
    <div class="rank-list">
      ${filtered.map(r => { const p = parseFloat(r.pct); return `<div class="rank-row" style="--rk:${r.color}">
           <b>${escapeHTML(r.name.replace(/\(.*/, ''))}<span>${escapeHTML(r.en)}</span></b>${speakBtn(r.en)}
           <span class="rank-bar"><i style="width:${/%/.test(r.pct) ? Math.max(1, p / 27 * 100) : 1}%"></i></span><em>${escapeHTML(r.pct)}</em>
           <small>${escapeHTML(r.desc)}</small>
         </div>`; }).join('')}
    </div>
    <h5>排位解锁条件</h5>
    <ul>
      <li>完成 <b>20 场无限制对战</b>（快速）解锁排位入口</li>
      <li>排位首次需打 <b>5 场定级赛</b>，定到 Iron II - Gold I 之间</li>
      <li>每周衰减：Diamond 以上 7 天没打会掉 RR；Iron-Plat 不衰减</li>
      <li><b>5 人小队限制</b>:Diamond 3 以下随便组，Diamond 3 - Imm 3 只能差 3 段以内，Radiant 只能 1v1 或 Radiant 5 人</li>
    </ul>
    <h5>上分</h5>
    <ol>
      <li>主修 1-2 个特工，把他们的 ult / 5 个技能玩到肌肉记忆</li>
      <li>每天 10 分钟 <b>瞄准训练</b>（Aim Lab / Kovaaks / 死亡竞赛）</li>
      <li>看 demo 复盘：死哪儿 / 为啥死 / 下次走哪</li>
      <li>麻烦队友：开麦 calling > 静音独狼</li>
      <li>玩 1-2 张地图刷胜场，熟图 > 全图都会一点</li>
    </ol>
  `;
}

function renderGuideTerms(c, search) {
  const searchLower = (search || '').toLowerCase();
  const total = TERMS_DATA_FLAT.length;
  // 搜索模式:扁平展示匹配项,显示类别小 chip
  if (searchLower) {
    const matches = TERMS_DATA_FLAT.filter(([k, v]) =>
      k.toLowerCase().includes(searchLower) || v.toLowerCase().includes(searchLower)
    );
    c.innerHTML = `
      <h4>新手术语<span class="count">${matches.length} / ${total}</span></h4>
      ${matches.length ? `<div class="term-list">${matches.map(([k, v, , , title]) => termRow(k, v, title)).join('')}</div>` : '<div class="guide-empty">没找到匹配的术语</div>'}
    `;
    return;
  }
  // 默认按类别分节展示
  c.innerHTML = `
    <h4>新手术语<span class="count">${total}</span></h4>
    <nav class="chips term-nav">
      ${TERMS_CATEGORIES.map(cat => `<button type="button" class="chip" data-cat="${cat.id}">${escapeHTML(cat.title)}<span>${cat.terms.length}</span></button>`).join('')}
    </nav>
    ${TERMS_CATEGORIES.map(cat => `
      <section id="term-cat-${cat.id}">
        <h5>${escapeHTML(cat.title)}${cat.subtitle ? `<span>${escapeHTML(cat.subtitle)}</span>` : ''}</h5>
        <div class="term-list">${cat.terms.map(([k, v]) => termRow(k, v)).join('')}</div>
      </section>
    `).join('')}
  `;
  // 用脚本滚过去,不用 # 锚点:锚点会改地址栏,把分享串冲掉
  c.querySelector('.term-nav').addEventListener('click', e => {
    const b = e.target.closest('[data-cat]');
    if (b) c.querySelector('#term-cat-' + b.dataset.cat).scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}
function termRow(k, v, title = '') {
  const [en, ...zh] = k.split('/').map(s => s.trim());
  return `<div class="term-row">${speakBtn(en)}<b>${escapeHTML(zh.join(' / ') || en)}<span>${escapeHTML(zh.length ? en : '')}</span></b><p>${escapeHTML(v)}</p>${title ? `<span class="tag">${escapeHTML(title)}</span>` : ''}</div>`;
}

function renderGuideErrors(c, search) {
  const filtered = ERRORS_DATA.filter(([code, name, sol]) => !search ||
    code.toLowerCase().includes(search) || name.toLowerCase().includes(search));
  c.innerHTML = `
    <h4>错误代码</h4>
    <table class="err-table">
      <thead><tr><th>错误码</th><th>什么意思</th><th>怎么办</th></tr></thead>
      <tbody>
        ${filtered.map(([code, name, sol]) =>
          `<tr><td><code>${escapeHTML(code)}</code></td><td><b>${escapeHTML(name)}</b></td><td>${escapeHTML(sol)}</td></tr>`
        ).join('')}
      </tbody>
    </table>
    <h5>通用排查步骤</h5>
    <ol>
      <li>重启 Riot Client / Valorant</li>
      <li>管理员身份运行 <code>net stop vgc &amp;&amp; net start vgc</code>（重启反作弊）</li>
      <li>更新显卡驱动 + Windows</li>
      <li>关 VPN / 加速器排查网络</li>
      <li>最后：卸了重装 Vanguard（C:\\Program Files\\Riot Vanguard）</li>
    </ol>
    ${filtered.length === 0 ? '<div class="guide-empty">没找到匹配的错误码</div>' : ''}
  `;
}

// ================= SKINS LIBRARY(皮肤库)=================
// 皮肤清单单独一份(skins.json:武器 uuid → 皮肤),画板能用以后才在后台下,到了挂回 state.weapons[].skins。
// 皮肤库、商城打开时它还没到,就先写「载入中」,到了再画
let _skinsIn = null;
const loadSkins = () => _skinsIn ||= fetch(`${ASSETS}/data/skins.json`).then(r => r.json())
  .then(by => state.weapons.forEach(w => { w.skins = by[w.uuid] || []; })).catch(e => { _skinsIn = null; throw e; });
const skinsReady = () => state.weapons.some(w => w.skins);
function waitSkins(box, draw) {
  box.innerHTML = '<div class="skins-empty">载入中…</div>';
  loadSkins().then(draw, () => { box.innerHTML = '<div class="skins-empty">没载入成功，检查一下网络再打开</div>'; });
}
// tier 元数据从 valorant-api /v1/contenttiers 拉(国服 zh-CN)
// 跳过 random / standard 这类不算"皮肤"的 default
const isRealSkin = sk => !!(sk.displayIcon && sk.contentTierUuid) && !/^(random|standard|\bdefault\b)/i.test(sk.displayName || '');
const countRealSkins = () => state.weapons.reduce((n, w) => n + (w.skins || []).filter(isRealSkin).length, 0);
let _skinsState = { weapon: '', tier: '', search: '' };

function setupSkins() {
  const btn = document.getElementById('skinsBtn');
  const modal = document.getElementById('skinsModal');
  if (!btn || !modal) return;
  btn.addEventListener('click', () => {
    modal.classList.remove('hidden');
    renderSkinsLib();
  });
  modal.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', () => modal.classList.add('hidden')));
  // 武器下拉
  const sel = document.getElementById('skinsWeapon');
  if (sel && !sel.dataset.built) {
    sel.dataset.built = '1';
    state.weapons
      .sort((a, b) => (nameOf(a) || '').localeCompare(nameOf(b) || ''))
      .forEach(w => {
        const opt = document.createElement('option');
        opt.value = w.uuid; opt.textContent = nameOf(w);
        sel.appendChild(opt);
      });
    sel.addEventListener('change', e => {
      _skinsState.weapon = e.target.value;
      renderSkinsLib();
    });
  }
  // tier chip 行
  const tierWrap = document.getElementById('skinsTierChips');
  if (tierWrap && !tierWrap.dataset.built) {
    tierWrap.dataset.built = '1';
    const allChip = document.createElement('button');
    allChip.className = 'skins-tier-chip active';
    allChip.dataset.tier = '';
    allChip.innerHTML = '<i class="stc-dot"></i>全部等级';
    tierWrap.appendChild(allChip);
    // ❤ 收藏夹 chip
    const favChip = document.createElement('button');
    favChip.className = 'skins-tier-chip';
    favChip.dataset.tier = 'fav';
    favChip.innerHTML = `${ic('heart')}我的收藏<span id="skinsFavCount" class="count">0</span>`;
    tierWrap.appendChild(favChip);
    Object.values(state.contentTiers)
      .sort((a, b) => a.rank - b.rank)
      .forEach(t => {
        const chip = document.createElement('button');
        chip.className = 'skins-tier-chip';
        chip.dataset.tier = t.uuid;
        const color = '#' + (t.highlightColor || 'a78bfa').slice(0, 6);
        chip.innerHTML = `<i class="stc-dot"></i>${escapeHTML(t.displayName)}`;
        chip.style.setProperty('--tc', color);
        tierWrap.appendChild(chip);
      });
    updateSkinsFavCount();
    tierWrap.querySelectorAll('.skins-tier-chip').forEach(c => {
      c.addEventListener('click', () => {
        tierWrap.querySelectorAll('.skins-tier-chip').forEach(x => x.classList.remove('active'));
        c.classList.add('active');
        _skinsState.tier = c.dataset.tier;
        renderSkinsLib();
      });
    });
  }
  // 搜索框
  const search = document.getElementById('skinsSearch');
  if (search) {
    search.addEventListener('input', e => {
      _skinsState.search = e.target.value.trim().toLowerCase();
      renderSkinsLib();
    });
  }
}

function tierMeta(uuid) {
  const t = state.contentTiers[uuid];
  if (!t) return { color: '#8e8e93', name: '' };
  return { color: '#' + (t.highlightColor || 'a78bfa').slice(0, 6), name: t.displayName };
}

// ---- 皮肤收藏夹 ----
const SKIN_FAVS_KEY = 'valoplant-skin-favs-v1';
function loadSkinFavs() {
  try { return new Set(JSON.parse(localStorage.getItem(SKIN_FAVS_KEY) || '[]')); }
  catch { return new Set(); }
}
function saveSkinFavs(set) {
  try { localStorage.setItem(SKIN_FAVS_KEY, JSON.stringify([...set])); } catch {}
}
function toggleSkinFav(uuid) {
  const favs = loadSkinFavs();
  if (favs.has(uuid)) favs.delete(uuid); else favs.add(uuid);
  saveSkinFavs(favs);
  return favs.has(uuid);
}

function renderSkinsLib() {
  const grid = document.getElementById('skinsGrid');
  const countEl = document.getElementById('skinsCount');
  if (!grid) return;
  if (!skinsReady()) return waitSkins(grid, renderSkinsLib);
  const favs = loadSkinFavs();
  // 拼出全部待筛选皮肤
  const all = [];
  state.weapons.forEach(w => {
    if (_skinsState.weapon && w.uuid !== _skinsState.weapon) return;
    (w.skins || []).forEach(sk => {
      // 跳过 random / standard / default 这种非真实皮肤
      if (!isRealSkin(sk)) return;
      const nm = (sk.displayName || '').toLowerCase();
      // 收藏过滤(tier === 'fav' 是特殊值)
      if (_skinsState.tier === 'fav') {
        if (!favs.has(sk.uuid)) return;
      } else if (_skinsState.tier && sk.contentTierUuid !== _skinsState.tier) return;
      if (_skinsState.search && nm.indexOf(_skinsState.search) === -1) return;
      all.push({ skin: sk, weapon: w });
    });
  });
  countEl.textContent = all.length;
  if (all.length === 0) {
    grid.innerHTML = '<div class="skins-empty">没找到匹配的皮肤</div>';
    return;
  }
  // 排序:按 tier rank 降(终极→精选)再按名字
  all.sort((a, b) => {
    const ra = (state.contentTiers[a.skin.contentTierUuid] || {}).rank || 0;
    const rb = (state.contentTiers[b.skin.contentTierUuid] || {}).rank || 0;
    if (ra !== rb) return rb - ra;
    return (a.skin.displayName || '').localeCompare(b.skin.displayName || '');
  });
  // 性能:超过 200 个只显示前 200(终极/传奇优先)
  const MAX = 240;
  const shown = all.slice(0, MAX);
  grid.innerHTML = shown.map(({ skin, weapon }) => {
    const tm = tierMeta(skin.contentTierUuid);
    const isFav = favs.has(skin.uuid);
    return `<div class="skin-card" data-skin="${skin.uuid}" data-weapon="${weapon.uuid}" style="--tc:${tm.color}">
      <img class="skin-card-img" src="${skin.displayIcon}" alt="${escapeHTML(skin.displayName || '')}" loading="lazy">
      <div class="skin-card-name">${escapeHTML(skin.displayName || '')}</div>
      <div class="skin-card-tier">${escapeHTML(tm.name || '')}</div>
      <button class="skin-fav ${isFav ? 'on' : ''}" data-skinfav="${skin.uuid}" title="收藏" aria-label="收藏" aria-pressed="${isFav}">${ic('heart')}</button>
    </div>`;
  }).join('') + (all.length > MAX ? `<div class="skins-empty">还有 ${all.length - MAX} 个没列出来，用搜索或左边的筛选缩小范围</div>` : '');
  grid.querySelectorAll('.skin-card').forEach(card => {
    card.addEventListener('click', e => {
      if (e.target.closest('.skin-fav')) return;
      openSkinDetail(card.dataset.weapon, card.dataset.skin);
    });
  });
  grid.querySelectorAll('.skin-fav').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const on = toggleSkinFav(btn.dataset.skinfav);
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on);
      updateSkinsFavCount();
    });
  });
}
function updateSkinsFavCount() {
  const el = document.getElementById('skinsFavCount');
  if (el) el.textContent = loadSkinFavs().size;
}

function openSkinDetail(weaponUuid, skinUuid) {
  const w = state.weapons.find(x => x.uuid === weaponUuid);
  if (!w) return;
  const sk = (w.skins || []).find(x => x.uuid === skinUuid);
  if (!sk) return;
  const tm = tierMeta(sk.contentTierUuid);
  const modal = document.getElementById('skinDetail');
  modal.classList.remove('hidden');
  modal.querySelector('.skin-detail-card').style.setProperty('--tc', tm.color);
  document.getElementById('skinDetailName').textContent = sk.displayName || '';
  document.getElementById('skinDetailTier').textContent = tm.name || '';
  // 大图优先用 chroma[0].fullRender / displayIcon
  const big = (sk.chromas && sk.chromas[0] && (sk.chromas[0].fullRender || sk.chromas[0].displayIcon)) || sk.displayIcon;
  document.getElementById('skinDetailImg').src = big;
  // levels list
  const levelsEl = document.getElementById('skinDetailLevels');
  levelsEl.textContent = `${(sk.levels || []).length} 级 · ${(sk.chromas || []).length} 个变种`;
  // chromas
  const chromasEl = document.getElementById('skinDetailChromas');
  chromasEl.innerHTML = '';
  (sk.chromas || []).forEach((ch, i) => {
    const swatch = ch.swatch || ch.displayIcon || sk.displayIcon;
    const b = document.createElement('button');
    b.className = 'skin-detail-chroma' + (i === 0 ? ' active' : '');
    b.style.setProperty('--tc', tm.color);
    if (swatch) b.style.backgroundImage = `url(${swatch})`;
    b.title = ch.displayName || '';
    b.addEventListener('click', () => {
      chromasEl.querySelectorAll('.skin-detail-chroma').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      document.getElementById('skinDetailImg').src = ch.fullRender || ch.displayIcon || sk.displayIcon;
    });
    chromasEl.appendChild(b);
  });
  // 关闭按钮
  modal.querySelectorAll('[data-close]').forEach(el => el.onclick = () => modal.classList.add('hidden'));
}

// ================= DAILY SHOP(每日商城模拟)=================
// 基于今日 UTC 日期做 seed,同一天打开 4 件皮肤一致;UTC 0:00 倒计时
// 偏好等级权重:豪华 40% / 卓越 30% / 传奇 20% / 终极 10%(精选基本不在商城)
let _shopSeed = 0;
function setupShop() {
  const btn = document.getElementById('shopBtn');
  const modal = document.getElementById('shopModal');
  if (!btn || !modal) return;
  btn.addEventListener('click', () => {
    _shopSeed = todayShopSeed();
    modal.classList.remove('hidden');
    renderShop();
    startShopTimer();
  });
  modal.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', () => {
    modal.classList.add('hidden');
    stopShopTimer();
  }));
  document.getElementById('shopReroll').addEventListener('click', () => {
    _shopSeed = Date.now();  // 重摇用当前时间
    renderShop();
  });
}

function todayShopSeed() {
  const d = new Date();
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
}
function seededRandom(seed) {
  let s = seed | 0;
  return function () {
    s = (s * 16807) % 2147483647;
    return (s & 0x7fffffff) / 2147483647;
  };
}

function renderShop() {
  const grid = document.getElementById('shopGrid');
  if (!grid) return;
  if (!skinsReady()) return waitSkins(grid, renderShop);
  // 收集所有可商城皮肤(有 tier 的)
  const pool = [];
  state.weapons.forEach(w => {
    (w.skins || []).forEach(sk => {
      if (!isRealSkin(sk)) return;
      pool.push({ skin: sk, weapon: w });
    });
  });
  if (pool.length === 0) { grid.innerHTML = '<div class="skins-empty">皮肤池为空</div>'; return; }
  const rng = seededRandom(_shopSeed);
  // 取 4 个不重复
  const picks = [];
  const seen = new Set();
  let tries = 0;
  while (picks.length < 4 && tries < 200) {
    const i = Math.floor(rng() * pool.length);
    if (!seen.has(i)) { seen.add(i); picks.push(pool[i]); }
    tries++;
  }
  grid.innerHTML = picks.map(({ skin, weapon }) => {
    const tm = tierMeta(skin.contentTierUuid);
    const price = skinShopPrice(skin);
    return `<div class="shop-item" data-skin="${skin.uuid}" data-weapon="${weapon.uuid}" style="--tc:${tm.color}">
      <img src="${skin.displayIcon}" alt="${escapeHTML(skin.displayName || '')}" loading="lazy">
      <div class="shop-item-cap"><b class="shop-item-name">${escapeHTML(skin.displayName || '')}</b><span class="shop-item-tier">${escapeHTML(tm.name || '')}</span><span class="shop-item-price">${price} VP</span></div>
    </div>`;
  }).join('');
  grid.querySelectorAll('.shop-item').forEach(it => {
    it.addEventListener('click', () => openSkinDetail(it.dataset.weapon, it.dataset.skin));
  });
}

// 价格按 tier 估算:精选 875 / 豪华 1275 / 卓越 1775 / 传奇 2175 / 终极 2475
function skinShopPrice(skin) {
  const t = state.contentTiers[skin.contentTierUuid];
  if (!t) return 1275;
  return [875, 1275, 1775, 2175, 2475][t.rank] || 1275;
}

// ================= TOOLS MODAL(统计 + 计时器 + RR + 经济)=================
let _toolsCurrentTab = 'stats';
function setupStats() {
  const btn = document.getElementById('statsBtn');
  const modal = document.getElementById('statsModal');
  if (!btn || !modal) return;
  btn.addEventListener('click', () => {
    modal.classList.remove('hidden');
    renderToolsTab(_toolsCurrentTab);
  });
  modal.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', () => {
    modal.classList.add('hidden');
    stopTimer();
  }));
  modal.querySelectorAll('.tools-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      modal.querySelectorAll('.tools-tab').forEach(t => t.classList.toggle('active', t === tab));
      _toolsCurrentTab = tab.dataset.tool;
      renderToolsTab(_toolsCurrentTab);
    });
  });
}

function renderToolsTab(tab) {
  const c = document.getElementById('statsContent');
  if (!c) return;
  stopTimer();
  switch (tab) {
    case 'stats':   renderStats(); break;
    case 'timer':   renderTimer(c); break;
    case 'rr':      renderRRCalc(c); break;
    case 'econ':    renderEconCalc(c); break;
    case 'compare': renderWeaponCompare(c); break;
    case 'heatmap': renderHeatmap(c); break;
    case 'daily':   renderDailyTasks(c); break;
  }
}

function renderStats() {
  const c = document.getElementById('statsContent');
  if (!c) return;
  // 收集本地数据
  const allLineups = loadAllLineups();
  const lineupTotal = Object.values(allLineups).reduce((s, a) => s + (Array.isArray(a) ? a.length : 0), 0);
  const lineupsByMap = Object.entries(allLineups).map(([mapId, arr]) => {
    const m = state.maps.find(x => x.uuid === mapId);
    return { name: m ? (nameOf(m) || m.displayName) : mapId, count: arr.length };
  }).sort((a, b) => b.count - a.count);
  // agent 用得最多
  const agentCounts = {};
  Object.values(allLineups).forEach(arr => arr.forEach(l => {
    if (l.agent && l.agent.name) agentCounts[l.agent.name] = (agentCounts[l.agent.name] || 0) + 1;
  }));
  const topAgents = Object.entries(agentCounts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  // 准星
  const crosshairs = loadCrosshairs();
  const skinFavs = loadSkinFavs();
  // 自定义图
  const customMaps = state.maps.filter(m => m.isCustom);
  // 当前战术回合数
  const currentRounds = state.rounds ? state.rounds.length : 0;
  // localStorage 用量
  let lsBytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      lsBytes += (k.length + (localStorage.getItem(k) || '').length) * 2;
    }
  } catch {}
  const lsKB = (lsBytes / 1024).toFixed(1);
  const card = (label, val, sub) => `<div class="stats-card"><span>${label}</span><b>${val}</b><small>${sub}</small></div>`;
  const bars = (list, empty) => {
    const max = Math.max(1, ...list.map(x => x[1]));
    return list.length ? list.map(([name, n]) => `<div class="stats-bar"><span>${escapeHTML(name)}</span><i><u style="width:${Math.round(n / max * 100)}%"></u></i><b>${n}</b></div>`).join('') : `<p class="note">${empty}</p>`;
  };
  const official = state.maps.filter(m => !m.isCustom).length;
  c.innerHTML = `
    <div class="stats-grid">
      ${card('自己存的 Lineup', lineupTotal, lineupTotal ? `分布在 ${lineupsByMap.filter(x => x.count).length} 张图上` : '框选棋子，右键「保存为 Lineup」')}
      ${card('当前战术', currentRounds, `个回合 · ${escapeHTML(state.currentMap ? nameOf(state.currentMap) : '-')}`)}
      ${card('准星收藏', crosshairs.length, `另有 ${CH_PRESETS.length} 个职业预设`)}
      ${card('皮肤收藏', skinFavs.size, skinsReady() ? `库里一共 ${countRealSkins()} 款` : '')}
      ${card('自定义地图', customMaps.length, `官方图 ${official} 张`)}
      ${card('浏览器存储', lsKB >= 1024 ? (lsKB / 1024).toFixed(1) + ' MB' : Math.round(lsKB) + ' KB', '上限通常 5–10 MB')}
    </div>
    <div class="stats-cols">
      <section><h4>用得最多的特工</h4>${bars(topAgents.map(([n, k]) => { const a = state.agents.find(x => x.displayName === n); return [a ? nameOf(a) : n, k]; }), '存过 Lineup 之后，这里会排出前五')}</section>
      <section><h4>各地图的 Lineup</h4>${bars(lineupsByMap.filter(x => x.count).slice(0, 8).map(x => [x.name, x.count]), '还没有自己存的')}</section>
    </div>
  `;
}

// ---- ⏱ 训练计时器 ----
let _timerStart = 0;
let _timerElapsed = 0;
let _timerRunning = false;
let _timerRaf = null;
let _timerLaps = [];

function renderTimer(c) {
  c.innerHTML = `
    <div class="timer-wrap">
      <div class="timer-display" id="timerDisp">00:00.<span class="timer-ms">000</span></div>
      <div class="timer-controls">
        <button class="btn" id="timerResetBtn">重置</button>
        <button class="btn btn-main" id="timerStartBtn">开始</button>
        <button class="btn" id="timerLapBtn">记一次</button>
      </div>
      <div class="timer-laps" id="timerLaps"></div>
      <p class="note">练 Lineup、走点位的时候掐时间，看每次有没有更快</p>
    </div>
  `;
  refreshTimerDisplay();
  refreshLapsList();
  c.querySelector('#timerStartBtn').addEventListener('click', () => {
    if (_timerRunning) pauseTimer(); else startTimer();
  });
  c.querySelector('#timerLapBtn').addEventListener('click', recordLap);
  c.querySelector('#timerResetBtn').addEventListener('click', resetTimer);
}

function startTimer() {
  if (_timerRunning) return;
  _timerStart = performance.now() - _timerElapsed;
  _timerRunning = true;
  const btn = document.getElementById('timerStartBtn');
  if (btn) btn.textContent = '暂停';
  const tick = () => {
    if (!_timerRunning) return;
    _timerElapsed = performance.now() - _timerStart;
    refreshTimerDisplay();
    _timerRaf = requestAnimationFrame(tick);
  };
  tick();
}
function pauseTimer() {
  _timerRunning = false;
  if (_timerRaf) cancelAnimationFrame(_timerRaf);
  const btn = document.getElementById('timerStartBtn');
  if (btn) btn.textContent = _timerElapsed ? '继续' : '开始';
}
function stopTimer() { pauseTimer(); }
function resetTimer() {
  pauseTimer();
  _timerElapsed = 0; _timerLaps = [];
  refreshTimerDisplay();
  refreshLapsList();
  const btn = document.getElementById('timerStartBtn');
  if (btn) btn.textContent = '开始';
}
function recordLap() {
  if (_timerElapsed === 0) return;
  _timerLaps.unshift(_timerElapsed);
  refreshLapsList();
}
function refreshTimerDisplay() {
  const disp = document.getElementById('timerDisp');
  if (!disp) return;
  const ms = _timerElapsed | 0;
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const cs = ms % 1000;
  disp.innerHTML = `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}.<span class="timer-ms">${String(cs).padStart(3,'0')}</span>`;
}
function refreshLapsList() {
  const list = document.getElementById('timerLaps');
  if (!list) return;
  if (_timerLaps.length === 0) { list.innerHTML = ''; return; }
  list.innerHTML = _timerLaps.map((ms, i) => {
    const idx = _timerLaps.length - i;
    const m = Math.floor(ms / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const cs = (ms % 1000) | 0;
    const best = _timerLaps.length > 1 && ms === Math.min(..._timerLaps);
    return `<div class="timer-lap${best ? ' best' : ''}"><span>第 ${idx} 次${best ? ' · 最快' : ''}</span><span class="timer-lap-time">${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}.${String(cs).padStart(3,'0')}</span></div>`;
  }).join('');
}

// ---- 🏆 段位 RR 计算器 ----
// 简单线性模型:平均每场 RR + 胜率 → 估算到目标段位还需多少场
function renderRRCalc(c) {
  const ranks = sel => RANKS_DATA.map((r, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${escapeHTML(r.name)}</option>`).join('');
  const row = (id, label, inner) => `<div class="calc-row"><label for="${id}">${label}</label>${inner}</div>`;
  const pick = (id, label, opts) => row(id, label, `<select class="field" id="${id}">${opts}</select>`);
  const num = (id, label, min, max, v) => row(id, label, `<input type="number" class="field" id="${id}" min="${min}" max="${max}" value="${v}">`);
  c.innerHTML = `
    <div class="calc-form">
      ${pick('rrFromRank', '当前段位', ranks(0))}
      ${pick('rrFromTier', '当前小段', '<option value="0">1</option><option value="1">2</option><option value="2">3</option>')}
      ${num('rrFromRR', '当前 RR', 0, 99, 50)}
      ${pick('rrToRank', '目标段位', ranks(Math.min(RANKS_DATA.length - 1, 5)))}
      ${num('rrPerWin', '赢一场平均加多少 RR', 5, 50, 22)}
      ${num('rrPerLoss', '输一场平均扣多少 RR', 5, 40, 18)}
      ${num('rrWinRate', '胜率 %', 10, 90, 55)}
    </div>
    <div class="calc-result"><span>还需要打</span><b id="rrResult"></b><small id="rrDetail"></small></div>
  `;
  const update = () => {
    const fromRank = +document.getElementById('rrFromRank').value;
    const fromTier = +document.getElementById('rrFromTier').value;
    const fromRR = +document.getElementById('rrFromRR').value || 0;
    const toRank = +document.getElementById('rrToRank').value;
    const perWin = +document.getElementById('rrPerWin').value || 20;
    const perLoss = +document.getElementById('rrPerLoss').value || 20;
    const winRate = (+document.getElementById('rrWinRate').value || 50) / 100;
    // 每段 3 小段 × 100 RR = 300 / 段(Radiant 除外)
    const totalCurrent = fromRank * 300 + fromTier * 100 + fromRR;
    const totalTarget = toRank * 300;
    const needRR = totalTarget - totalCurrent;
    if (needRR <= 0) {
      document.getElementById('rrResult').textContent = '已经到了';
      document.getElementById('rrDetail').textContent = '目标段位已达成或低于当前';
      return;
    }
    const avgRRPerGame = perWin * winRate - perLoss * (1 - winRate);
    if (avgRRPerGame <= 0) {
      document.getElementById('rrResult').textContent = '∞ 场';
      document.getElementById('rrDetail').textContent = '当前胜率不够覆盖输扣 RR，先提高胜率';
      return;
    }
    const games = Math.ceil(needRR / avgRRPerGame);
    document.getElementById('rrResult').textContent = `${games} 场`;
    document.getElementById('rrDetail').innerHTML = `差 <b>${needRR}</b> RR · 每场净 +${avgRRPerGame.toFixed(1)} RR · 约 <b>${Math.ceil(games * winRate)}</b> 胜 / <b>${games - Math.ceil(games * winRate)}</b> 负`;
  };
  c.querySelectorAll('input, select').forEach(el => el.addEventListener('input', update));
  update();
}

// ---- 💰 经济计算器:模拟 12 回合经济演变 ----
function renderEconCalc(c) {
  const seq = Array(12).fill('L');  // 12 回合,W/L
  let start = 800;
  c.innerHTML = `
    <div class="econ-chart" id="econRounds"></div>
    <p class="note">点每一回合切换输赢。柱子是那一回合开始时手里的钱，够全枪（3700）的是亮的。按赢 3000、输 1900 起连败递增、每回合平均 1 杀估算。</p>
    <div class="calc-form"><div class="calc-row"><label for="econStart">起手钱</label><input type="number" class="field" id="econStart" min="0" max="9000" step="100" value="${start}"></div></div>
    <div class="calc-result"><span>12 回合每人一共花掉</span><b id="econResult"></b><small id="econDetail"></small></div>
  `;
  const chart = c.querySelector('#econRounds');
  const update = () => {
    let cash = start, lossStreak = 0, total = 0, buys = 0;
    const had = [];
    seq.forEach((r, i) => {
      had.push(cash);
      const spend = Math.min(cash, 3700);     // 全枪局基本盘;钱不够就花光
      cash -= spend; total += spend;
      if (spend >= 3700) buys++;
      if (r === 'W') { cash += 3200; lossStreak = 0; }
      else { cash += [1900, 2400, 2900][Math.min(lossStreak, 2)]; lossStreak++; }
      cash = Math.min(cash, 9000);
    });
    chart.innerHTML = seq.map((r, i) => `<button type="button" class="econ-round-btn ${r === 'W' ? 'win' : 'lose'} ${had[i] >= 3700 ? 'full' : ''}" data-i="${i}" title="第 ${i + 1} 回合开始时 ${had[i]} 钱"><em>${had[i]}</em><i style="height:${Math.max(3, had[i] / 90)}%"></i><b>${i + 1}</b><span>${r === 'W' ? '赢' : '输'}</span></button>`).join('');
    c.querySelector('#econResult').textContent = total.toLocaleString();
    c.querySelector('#econDetail').textContent = `能打 ${buys} 次全枪，打完还剩 ${cash}`;
  };
  chart.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { const i = +b.dataset.i; seq[i] = seq[i] === 'W' ? 'L' : 'W'; update(); } });
  c.querySelector('#econStart').addEventListener('input', e => { start = Math.max(0, Math.min(9000, +e.target.value || 0)); update(); });
  update();
}

// ---- 🔫 武器对比 ----
let _cmpA = null, _cmpB = null;
function renderWeaponCompare(c) {
  // 默认 Vandal vs Phantom
  if (!_cmpA) _cmpA = state.weapons.find(w => w.displayName === 'Vandal') || state.weapons[0];
  if (!_cmpB) _cmpB = state.weapons.find(w => w.displayName === 'Phantom') || state.weapons[1];
  const opts = state.weapons
    .filter(w => w.weaponStats)
    .sort((a, b) => (nameOf(a) || '').localeCompare(nameOf(b) || ''))
    .map(w => `<option value="${w.uuid}">${escapeHTML(nameOf(w))}</option>`).join('');
  const stat = w => w.weaponStats || {}, dr = w => (stat(w).damageRanges || [])[0] || {};
  const wall = w => { const m = (stat(w).wallPenetration || '').match(/::(\w+)$/); return m ? { Low: 1, Medium: 2, High: 3 }[m[1]] || 0 : 0; };
  const side = (w, k) => `<div class="cmp-side"><select id="cmpSel${k}" class="field" aria-label="武器 ${k}">${opts}</select><img src="${ASSETS}/weapons/${SAFE(w.displayName)}.png" alt=""><b>${escapeHTML(nameOf(w))}</b></div>`;
  // 名称、取值、单位、哪边算好(价格不评好坏)
  const rows = [
    ['价格', w => (w.shopData || {}).cost || 0, '', ''],
    ['弹夹', w => stat(w).magazineSize, '发', 'hi'],
    ['射速', w => stat(w).fireRate, '发/秒', 'hi'],
    ['装弹', w => stat(w).reloadTimeSeconds, '秒', 'lo'],
    ['跑动倍率', w => stat(w).runSpeedMultiplier, '×', 'hi'],
    ['头部伤害（近）', w => dr(w).headDamage, '', 'hi'],
    ['身体伤害（近）', w => dr(w).bodyDamage, '', 'hi'],
    ['腿部伤害（近）', w => dr(w).legDamage, '', 'hi'],
    ['穿墙', wall, '', 'hi'],
  ];
  const show = (label, v, unit) => label === '穿墙' ? ['—', '低', '中', '高'][v || 0] : v == null ? '—' : `${Math.round(v * 100) / 100}${unit ? ' ' + unit : ''}`;
  c.innerHTML = `
    <div class="cmp-row">${side(_cmpA, 'A')}${side(_cmpB, 'B')}</div>
    <table class="cmp-table" id="cmpTable"><tbody>
      ${rows.map(([label, get, unit, better]) => {
        const a = get(_cmpA), b = get(_cmpB), max = Math.max(a || 0, b || 0) || 1;
        const win = better && a != null && b != null && a !== b ? ((better === 'hi') === (a > b) ? 'A' : 'B') : '';
        return `<tr><td class="${win === 'A' ? 'cmp-win' : ''}"><span>${show(label, a, unit)}</span><i><u style="width:${(a || 0) / max * 100}%"></u></i></td><th>${label}</th><td class="${win === 'B' ? 'cmp-win' : ''}"><i><u style="width:${(b || 0) / max * 100}%"></u></i><span>${show(label, b, unit)}</span></td></tr>`;
      }).join('')}
    </tbody></table>
  `;
  [['A', _cmpA], ['B', _cmpB]].forEach(([k, w]) => {
    const sel = c.querySelector('#cmpSel' + k);
    sel.value = w.uuid;
    sel.addEventListener('change', e => { const n = state.weapons.find(x => x.uuid === e.target.value); if (k === 'A') _cmpA = n; else _cmpB = n; renderWeaponCompare(c); });
  });
}

// ---- 🎲 每日训练任务 ----
const DAILY_KEY = 'valoplant-daily-tasks-v1';
const DAILY_TEMPLATES = [
  { tpl: '在 {map} 上，用 {agent}（{role}）练习 {n} 个 {kind} lineup', kinds: ['烟雾', '闪光', '伤害', '侦察', '布置'] },
  { tpl: '打 1 局死亡竞赛，用 {pro} 的准星 code，目标 K/D > 1.5', pros: ['TenZ', 'Asuna', 'Demon1', 'yay', 'nAts', 'Aspas', 'Derke'] },
  { tpl: '在 {map} 的 {site} 防守，只用 {weapon} 撑 3 个回合', weapons: ['鬼魅', '正义', '骇灵', '雄鹿', '判官', '狂徒', '幻影'] },
  { tpl: '一句话 calling 练习：对照「攻略 → 新手术语」朗读 5 个英文术语' },
  { tpl: '看 1 个 Lineup 视频 + 在战术板上画出来，然后保存' },
  { tpl: '用 {pro} 的准星，在「准星 → 画板预览」模式下试一张地图', pros: ['TenZ', 'Asuna', 'Demon1', 'ScreaM', 'cNed'] },
  { tpl: '用 {role} 位玩 5 局快速对战，目标助攻数 > 击杀数', roles: ['先锋', '哨位', '控场'] },
  { tpl: '在「工具集 → 经济」里模拟 12 回合，看你队的钱花得对不对' },
  { tpl: '截图当前战术板，发到群里让队友点评（分享按钮一键 URL）' },
];
function loadDailyState() {
  try { return JSON.parse(localStorage.getItem(DAILY_KEY) || '{}'); } catch { return {}; }
}
function saveDailyState(s) {
  try { localStorage.setItem(DAILY_KEY, JSON.stringify(s)); } catch {}
}
function todaysDailySeed() {
  return todayShopSeed();  // 复用 UTC YYYYMMDD,商城 + 训练同 seed 同一天稳定
}
function pickDaily(seed) {
  const rng = seededRandom(seed);
  // 取 3 个不重复 template
  const picks = [];
  const seen = new Set();
  while (picks.length < 3 && seen.size < DAILY_TEMPLATES.length) {
    const i = Math.floor(rng() * DAILY_TEMPLATES.length);
    if (seen.has(i)) continue;
    seen.add(i);
    const t = DAILY_TEMPLATES[i];
    // 把占位符替换。特工和位置要出自同一个人(以前各抽各的,会抽出「捷风(控场)」)
    const who = state.agents[Math.floor(rng() * state.agents.length)];
    const tpl = t.tpl
      .replace('{map}', nameOf(state.maps.filter(m => !m.isCustom)[Math.floor(rng() * Math.max(1, state.maps.filter(m => !m.isCustom).length))]) || 'Ascent')
      .replace('{agent}', who ? nameOf(who) : 'Jett')
      .replace('{role}', t.roles ? t.roles[Math.floor(rng() * t.roles.length)] : who ? roleLabel(who) : '决斗')
      .replace('{n}', String(2 + Math.floor(rng() * 4)))
      .replace('{kind}', (t.kinds || ['烟雾'])[Math.floor(rng() * (t.kinds || ['烟雾']).length)])
      .replace('{pro}', (t.pros || ['TenZ'])[Math.floor(rng() * (t.pros || ['TenZ']).length)])
      .replace('{weapon}', (t.weapons || ['狂徒'])[Math.floor(rng() * (t.weapons || ['狂徒']).length)])
      .replace('{site}', ['A 包点', 'B 包点', '中路'][Math.floor(rng() * 3)]);
    picks.push({ idx: i, text: tpl });
  }
  return picks;
}
function renderDailyTasks(c) {
  const seed = todaysDailySeed();
  const dailyState = loadDailyState();
  const key = String(seed);
  const today = dailyState[key] || { picks: pickDaily(seed), done: {} };
  // 持久化(如果新生成)
  if (!dailyState[key]) {
    dailyState[key] = today;
    saveDailyState(dailyState);
  }
  const date = new Date();
  const dateStr = `${date.getUTCFullYear()}-${String(date.getUTCMonth()+1).padStart(2,'0')}-${String(date.getUTCDate()).padStart(2,'0')} (UTC)`;
  const doneCount = today.picks.filter((_, i) => today.done[i]).length;
  c.innerHTML = `
    <div class="daily-head"><div><b>${doneCount === 3 ? '今天的都做完了' : `今天三件，做完 ${doneCount} 件`}</b><small>${dateStr}，零点（UTC）自动换一组</small></div><button class="btn" id="dailyReroll">${ic('shuffle')}换三件</button></div>
    <div class="daily-list">
      ${today.picks.map((p, i) => `<label class="daily-task ${today.done[i] ? 'done' : ''}"><input type="checkbox" class="tick" ${today.done[i] ? 'checked' : ''} data-daily-i="${i}"><span>${escapeHTML(p.text)}</span></label>`).join('')}
    </div>
  `;
  c.querySelectorAll('[data-daily-i]').forEach(cb => {
    cb.addEventListener('change', e => {
      const i = +e.target.dataset.dailyI;
      today.done[i] = e.target.checked;
      dailyState[key] = today;
      saveDailyState(dailyState);
      renderDailyTasks(c);  // 重渲染刷新状态
    });
  });
  c.querySelector('#dailyReroll').addEventListener('click', () => {
    today.picks = pickDaily(Date.now());
    today.done = {};
    dailyState[key] = today;
    saveDailyState(dailyState);
    renderDailyTasks(c);
  });
}

// ---- 📈 Lineup 热力图 ----
let _heatMapId = null, _heatOwn = false;
function lineupsForMap(m, ownOnly) {
  const own = loadAllLineups()[m.uuid] || [], ids = new Set(own.map(l => l.id));
  return ownOnly ? own : [...own, ...(((_publicLineupsByMap || {})[m.displayName.toLowerCase()]) || []).filter(l => !ids.has(l.id))];
}
function renderHeatmap(c) {
  const maps = state.maps.filter(m => lineupsForMap(m, _heatOwn).length);
  const seg = `<div class="seg"><button type="button" class="${_heatOwn ? '' : 'active'}" data-own="0">公共库 + 我的</button><button type="button" class="${_heatOwn ? 'active' : ''}" data-own="1">只看我的</button></div>`;
  if (!maps.some(m => m.uuid === _heatMapId)) _heatMapId = maps.some(m => m.uuid === state.currentMapId) ? state.currentMapId : maps[0] && maps[0].uuid;
  const m = maps.find(x => x.uuid === _heatMapId), cur = m ? lineupsForMap(m, _heatOwn) : [];
  c.innerHTML = `
    <div class="heat-top">${seg}<span class="heat-key"><i style="background:var(--r-sentinel)"></i>站位<i style="background:var(--r-duelist)"></i>落点</span></div>
    ${m ? `<div class="heat-body"><div id="heatContainer" class="heat-map"></div>
      <div class="heat-side"><p>${escapeHTML(nameOf(m))}上 ${cur.length} 条 Lineup 从哪扔、扔到哪，越亮越多人用。</p><div class="chips">${maps.map(x => `<button type="button" class="chip ${x.uuid === _heatMapId ? 'active' : ''}" data-mapid="${x.uuid}">${escapeHTML(nameOf(x))}<span>${lineupsForMap(x, _heatOwn).length}</span></button>`).join('')}</div></div></div>`
      : `<div class="empty">${ic('flame')}<b>还没有自己存的 Lineup</b><p>框选棋子，右键「保存为 Lineup」，这里就会亮起来。</p></div>`}`;
  c.onclick = e => {
    const o = e.target.closest('[data-own]'), b = e.target.closest('[data-mapid]');
    if (o) { _heatOwn = o.dataset.own === '1'; renderHeatmap(c); }
    else if (b && c.contains(b) && document.getElementById('heatContainer')) { _heatMapId = b.dataset.mapid; renderHeatmap(c); }
  };
  if (m) drawHeatmap(m, cur);
}

function drawHeatmap(m, lineups) {
  const box = document.getElementById('heatContainer');
  const img = new Image();
  img.onload = () => {
    if (!box.isConnected) return;
    const S = 900, cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const ctx = cv.getContext('2d');
    ctx.globalAlpha = 0.42;
    ctx.drawImage(img, 0, 0, S, S);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'lighter';     // 叠得越多越亮
    const weight = Math.min(0.5, 10 / Math.sqrt(Math.max(1, lineups.length)) / 2.2);
    const blob = (p, rgb) => {
      if (!p) return;
      const [x, y] = p.map(v => v * S), r = 26, g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${rgb},${weight})`); g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    };
    lineups.forEach(lu => { const x = luMeta(lu); blob(x.stand, '16,185,129'); blob(x.land, '239,68,68'); });
    box.replaceChildren(cv);
  };
  img.onerror = () => { box.innerHTML = '<div class="guide-empty">这张图没加载出来</div>'; };
  img.src = mapImg(m);
}

// ---- ⏱ Spike 倒计时(回合 100s / 下包 40s,讲战术 timing 用)----
const ROUND_DURATION = 100;   // Valorant 真实回合 1:40
const PLANT_DURATION = 45;    // 下包后 0:45 爆炸
let _spikeRemain = ROUND_DURATION;
let _spikePlanted = false;
let _spikeRunning = false;
let _spikeRaf = null;
let _spikeLastTick = 0;

function setupSpikeTimer() {
  const btn = document.getElementById('spikeBtn');
  const wrap = document.getElementById('spikeTimer');
  if (!btn || !wrap) return;
  btn.addEventListener('click', () => {
    wrap.classList.toggle('hidden');
    updateSpikeUI();
  });
  document.getElementById('spikeClose').addEventListener('click', () => {
    wrap.classList.add('hidden');
    spikeStop();
  });
  document.getElementById('spikeStart').addEventListener('click', () => {
    _spikeRunning ? spikeStop() : spikeStart();
  });
  document.getElementById('spikeReset').addEventListener('click', spikeReset);
  document.getElementById('spikePlant').addEventListener('click', spikePlant);
}
function spikeStart() {
  if (_spikeRunning) return;
  _spikeRunning = true;
  _spikeLastTick = performance.now();
  setBtn(document.getElementById('spikeStart'), 'pause');
  const tick = (now) => {
    if (!_spikeRunning) return;
    const dt = (now - _spikeLastTick) / 1000;
    _spikeLastTick = now;
    _spikeRemain -= dt;
    if (_spikeRemain <= 0) {
      _spikeRemain = 0;
      spikeStop();
      updateSpikeUI();
      return;
    }
    updateSpikeUI();
    _spikeRaf = requestAnimationFrame(tick);
  };
  _spikeRaf = requestAnimationFrame(tick);
}
function spikeStop() {
  _spikeRunning = false;
  if (_spikeRaf) cancelAnimationFrame(_spikeRaf);
  setBtn(document.getElementById('spikeStart'), 'play');
}
function spikeReset() {
  spikeStop();
  _spikePlanted = false;
  _spikeRemain = ROUND_DURATION;
  updateSpikeUI();
}
function spikePlant() {
  _spikePlanted = true;
  _spikeRemain = PLANT_DURATION;
  updateSpikeUI();
  if (!_spikeRunning) spikeStart();
}
function updateSpikeUI() {
  const t = document.getElementById('spikeTime');
  const l = document.getElementById('spikeLabel');
  const wrap = document.getElementById('spikeTimer');
  if (!t || !l || !wrap) return;
  const total = _spikeRemain;
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  t.textContent = `${m}:${String(s).padStart(2, '0')}`;
  l.textContent = _spikePlanted ? 'Spike 已下' : '回合';
  wrap.classList.toggle('urgent', _spikeRemain <= 10 && _spikeRemain > 0);
  wrap.classList.toggle('planted', _spikePlanted);
}

// ---- 🎥 演示模式(全屏 + 隐藏 UI)----
let _demoOn = false;
let _demoPlayTimer = null;
function setupDemoMode() {
  const btn = document.getElementById('demoBtn');
  if (btn) btn.addEventListener('click', toggleDemo);
  const bar = document.getElementById('demoBar');
  if (!bar) return;
  bar.querySelector('#demoExit').addEventListener('click', exitDemo);
  bar.querySelector('#demoPrev').addEventListener('click', () => {
    if (state.currentRoundIndex > 0) {
      switchRound(state.currentRoundIndex - 1);
      updateDemoBar();
    }
  });
  bar.querySelector('#demoNext').addEventListener('click', () => {
    if (state.currentRoundIndex < state.rounds.length - 1) {
      switchRound(state.currentRoundIndex + 1);
      updateDemoBar();
    }
  });
  bar.querySelector('#demoPlayPause').addEventListener('click', () => {
    if (_demoPlayTimer) demoPause(); else demoPlay();
  });
  ['pointermove', 'pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, () => { if (_demoOn) demoAwake(); }));
  // 按 Esc 先退的是浏览器的全屏,页面收不到这一下;跟着一起退出演示
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && _demoOn) exitDemo(); });
  // 时间轴拖拽 / 点击 seek
  const tl = bar.querySelector('#demoTimeline');
  if (tl) {
    const seekTo = (e) => {
      const rect = tl.getBoundingClientRect();
      const x = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
      const pct = Math.max(0, Math.min(1, x / rect.width));
      const n = state.rounds.length;
      const idx = Math.min(n - 1, Math.floor(pct * n));
      if (idx !== state.currentRoundIndex) {
        switchRound(idx);
        updateDemoBar();
      }
    };
    let dragging = false;
    tl.addEventListener('mousedown', e => { dragging = true; seekTo(e); });
    tl.addEventListener('mousemove', e => { if (dragging) seekTo(e); });
    window.addEventListener('mouseup', () => { dragging = false; });
    tl.addEventListener('click', seekTo);
    tl.addEventListener('touchstart', seekTo);
    tl.addEventListener('touchmove', seekTo);
  }
}
function toggleDemo() { _demoOn ? exitDemo() : enterDemo(); }
// 演示:只留画板和回合条,画板铺到窗口能给的最大(战术坐标不变,见 sizeCanvasToWrap)
let _demoIdle = null;
function demoAwake() {
  document.body.classList.remove('demo-idle');
  clearTimeout(_demoIdle);
  if (_demoOn) _demoIdle = setTimeout(() => document.body.classList.add('demo-idle'), 2600);
}
function enterDemo() {
  _demoOn = true;
  disarm(); clearLineupPreview();
  canvas.discardActiveObject(); canvas.requestRenderAll();
  document.body.classList.add('demo-mode');
  document.getElementById('demoBar').classList.remove('hidden');
  if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});   // 不让全屏(嵌在别处之类)就在窗口里演示
  updateDemoBar();
  demoAwake();
  rebackgroundIfResized();
}
function exitDemo() {
  _demoOn = false;
  demoPause();
  clearTimeout(_demoIdle);
  document.body.classList.remove('demo-mode', 'demo-idle');
  document.getElementById('demoBar').classList.add('hidden');
  document.getElementById('demoNote')?.classList.add('hidden');
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  rebackgroundIfResized();
}
function updateDemoBar() {
  const info = document.getElementById('demoInfo');
  if (info) info.textContent = `${(state.currentRoundIndex || 0) + 1} / ${state.rounds.length}`;
  // 备注浮窗
  const noteEl = document.getElementById('demoNote');
  const r = state.rounds[state.currentRoundIndex];
  document.getElementById('demoTitle').innerHTML = `<small>${escapeHTML(state.currentMap ? nameOf(state.currentMap) : '')}</small><b>${escapeHTML((r && r.name) || '')}</b>`;
  if (noteEl) {
    const note = r && r.note;
    if (note) {
      noteEl.textContent = note;
      noteEl.classList.remove('hidden');
    } else {
      noteEl.classList.add('hidden');
    }
  }
  // 更新时间轴 fill + thumb + ticks
  const tl = document.getElementById('demoTimeline');
  if (!tl) return;
  const n = Math.max(1, state.rounds.length);
  const cur = state.currentRoundIndex || 0;
  const pct = n === 1 ? 100 : (cur / (n - 1)) * 100;
  // 清空 children 重建
  tl.innerHTML = '';
  const fill = document.createElement('div');
  fill.className = 'demo-timeline-fill';
  fill.style.width = pct + '%';
  tl.appendChild(fill);
  const ticks = document.createElement('div');
  ticks.className = 'demo-timeline-ticks';
  if (n > 1) {
    for (let i = 0; i < n; i++) {
      const t = document.createElement('div');
      t.className = 'demo-timeline-tick';
      t.style.left = (i / (n - 1) * 100) + '%';
      ticks.appendChild(t);
      // v77: 有 note 的回合在 tick 上方显示小📝
      if (state.rounds[i] && state.rounds[i].note) {
        const marker = document.createElement('div');
        marker.className = 'demo-timeline-note';
        marker.style.left = (i / (n - 1) * 100) + '%';
        marker.title = state.rounds[i].note;
        ticks.appendChild(marker);
      }
    }
  }
  tl.appendChild(ticks);
  const thumb = document.createElement('div');
  thumb.className = 'demo-timeline-thumb';
  thumb.style.left = pct + '%';
  tl.appendChild(thumb);
}
function demoPlay() {
  setBtn(document.getElementById('demoPlayPause'), 'pause');
  const advance = () => {
    if (!_demoOn) return;
    if (state.currentRoundIndex >= state.rounds.length - 1) {
      demoPause();
      return;
    }
    switchRound(state.currentRoundIndex + 1);
    updateDemoBar();
  };
  _demoPlayTimer = setInterval(advance, 1800);
}
function demoPause() {
  if (_demoPlayTimer) { clearInterval(_demoPlayTimer); _demoPlayTimer = null; }
  setBtn(document.getElementById('demoPlayPause'), 'play');
}

let _shopTimer = null;
function startShopTimer() {
  stopShopTimer();
  const el = document.getElementById('shopTimer');
  function tick() {
    const now = new Date();
    const tom = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
    const ms = tom - now;
    const h = Math.floor(ms / 3600000);
    const m = Math.floor(ms % 3600000 / 60000);
    const s = Math.floor(ms % 60000 / 1000);
    el.textContent = `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')} 后换一批`;
  }
  tick();
  _shopTimer = setInterval(tick, 1000);
}
function stopShopTimer() {
  if (_shopTimer) { clearInterval(_shopTimer); _shopTimer = null; }
}

// ================= 📂 LOCAL FOLDER SYNC(File System Access API)=================
// 用户选一次本地文件夹 → IndexedDB 存 handle → 之后自动把 tactic / lineups / crosshairs / skin-favs
// 同步成 4 个 JSON 文件,复制文件夹到另一台机就是手动跨设备同步,完全本地无后端
const FOLDER_HANDLE_KEY = 'valoplant-folder-handle';

function isFSASupported() {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

// IndexedDB 持久化 directory handle(localStorage 不能存 handle)
function idbOpenHandles() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('valoplant-handles', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('h');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGetHandle(key) {
  try {
    const db = await idbOpenHandles();
    return await new Promise((res, rej) => {
      const t = db.transaction('h', 'readonly').objectStore('h').get(key);
      t.onsuccess = () => res(t.result);
      t.onerror = () => rej(t.error);
    });
  } catch { return null; }
}
async function idbPutHandle(key, val) {
  try {
    const db = await idbOpenHandles();
    return await new Promise((res, rej) => {
      const t = db.transaction('h', 'readwrite').objectStore('h').put(val, key);
      t.onsuccess = () => res(true);
      t.onerror = () => rej(t.error);
    });
  } catch { return false; }
}
async function idbDelHandle(key) {
  try {
    const db = await idbOpenHandles();
    return await new Promise(res => {
      const t = db.transaction('h', 'readwrite').objectStore('h').delete(key);
      t.onsuccess = () => res(true);
      t.onerror = () => res(false);
    });
  } catch { return false; }
}

let _folderHandle = null;
async function ensureFolderPermission(handle, mode = 'readwrite') {
  if (!handle) return false;
  const opts = { mode };
  if ((await handle.queryPermission(opts)) === 'granted') return true;
  return (await handle.requestPermission(opts)) === 'granted';
}

async function setupFolderSync() {
  const btn = document.getElementById('folderSyncBtn');
  if (!btn) return;
  if (!isFSASupported()) {
    btn.title = '当前浏览器不支持（Safari / Firefox）；需 Chrome / Edge';
    btn.style.opacity = '0.5';
  }
  // 启动时尝试恢复之前选的文件夹
  const saved = await idbGetHandle(FOLDER_HANDLE_KEY);
  if (saved) {
    _folderHandle = saved;
    btn.classList.add('folder-linked');
    btn.title = `已联动 · ${saved.name}`;
    // 不主动 sync,等用户改东西后 autoFolderSync 触发
  }
  btn.addEventListener('click', openFolderSyncDialog);
}

async function openFolderSyncDialog() {
  if (!isFSASupported()) {
    showToast('这个功能要用 Chrome / Edge / Arc 这类浏览器');
    return;
  }
  const on = _folderHandle;
  const d = openSheet({
    title: '本地文件夹', cls: 'sheet-ask', lead: '改了就自动写进你选的文件夹。放在 iCloud、OneDrive 里，就是跨设备同步。',
    body: `
      <div class="op-list">
        <button type="button" data-op="pick">${ic('folder')}<span><b>${on ? `已联动「${escapeHTML(on.name)}」` : '选一个文件夹'}</b><small>${on ? '点这里换一个' : '第一次会把现在的数据写进去'}</small></span></button>
        <button type="button" data-op="save" ${on ? '' : 'disabled'}>${ic('upload')}<span><b>现在写出去</b><small>战术、Lineup、准星、皮肤收藏，各一个 JSON</small></span></button>
        <button type="button" data-op="load" ${on ? '' : 'disabled'}>${ic('download')}<span><b>从文件夹读进来</b><small>换掉这个浏览器里的数据</small></span></button>
        <button type="button" data-op="unlink" ${on ? '' : 'disabled'}>${ic('x')}<span><b>不再联动</b><small>文件夹里的文件留着</small></span></button>
      </div>`,
  });
  d.addEventListener('click', async e => {
    const op = e.target.closest('[data-op]')?.dataset.op;
    if (!op) return;
    d.close();
    if (op === 'pick') await folderPick();
    else if (op === 'save') await folderSaveAll();
    else if (op === 'unlink') await folderUnlink();
    else if (op === 'load' && await askConfirm('用文件夹里的换掉现在的？', { detail: '这个浏览器里的战术、Lineup、准星和皮肤收藏会被覆盖。', ok: '读进来并覆盖', danger: true })) await folderLoadAll();
  });
}

async function folderPick() {
  try {
    const handle = await window.showDirectoryPicker({ mode: 'readwrite', id: 'valoplant-folder' });
    _folderHandle = handle;
    await idbPutHandle(FOLDER_HANDLE_KEY, handle);
    const btn = document.getElementById('folderSyncBtn');
    if (btn) { btn.classList.add('folder-linked'); btn.title = `已联动 · ${handle.name}`; }
    showToast(`已联动「${handle.name}」`);
    // 立即首次双向 sync:先读(若有),否则写
    const hasAny = await folderHasFile('tactic.json') || await folderHasFile('lineups.json');
    if (hasAny && await askConfirm('这个文件夹里已经有战术板的数据', { detail: '要读进来换掉现在的吗？选「取消」就反过来，用现在的写过去。', ok: '读进来' })) {
      await folderLoadAll();
    } else {
      await folderSaveAll();
    }
  } catch (e) {
    if (e.name !== 'AbortError') showToast('选择失败：' + e.message);
  }
}

async function folderUnlink() {
  _folderHandle = null;
  await idbDelHandle(FOLDER_HANDLE_KEY);
  const btn = document.getElementById('folderSyncBtn');
  if (btn) { btn.classList.remove('folder-linked'); btn.title = '选本地文件夹联动'; }
  showToast('已解除联动');
}

async function folderHasFile(name) {
  if (!_folderHandle) return false;
  try { await _folderHandle.getFileHandle(name); return true; }
  catch { return false; }
}

async function folderWriteJSON(filename, obj) {
  if (!_folderHandle) return false;
  if (!await ensureFolderPermission(_folderHandle)) return false;
  try {
    const fh = await _folderHandle.getFileHandle(filename, { create: true });
    const w = await fh.createWritable();
    await w.write(JSON.stringify(obj, null, 2));
    await w.close();
    return true;
  } catch (e) { console.warn('folder write', filename, e); return false; }
}

async function folderReadJSON(filename) {
  if (!_folderHandle) return null;
  if (!await ensureFolderPermission(_folderHandle, 'read')) return null;
  try {
    const fh = await _folderHandle.getFileHandle(filename);
    const f = await fh.getFile();
    return JSON.parse(await f.text());
  } catch { return null; }
}

async function folderSaveAll() {
  if (!_folderHandle) { showToast('请先选文件夹'); return; }
  const tac = localStorage.getItem(STORAGE_KEY);
  const lin = localStorage.getItem(LINEUPS_KEY);
  const ch = localStorage.getItem(CROSSHAIRS_KEY);
  const sf = localStorage.getItem(SKIN_FAVS_KEY);
  let n = 0;
  if (tac) { if (await folderWriteJSON('tactic.json', JSON.parse(tac))) n++; }
  if (lin) { if (await folderWriteJSON('lineups.json', JSON.parse(lin))) n++; }
  if (ch)  { if (await folderWriteJSON('crosshairs.json', JSON.parse(ch))) n++; }
  if (sf)  { if (await folderWriteJSON('skin-favs.json', JSON.parse(sf))) n++; }
  // 加一个 readme 给用户看
  await folderWriteJSON('_valoplant.json', { generator: 'valoplant', updatedAt: new Date().toISOString(), files: ['tactic.json','lineups.json','crosshairs.json','skin-favs.json'] });
  showToast(`已写出 ${n} 个文件到「${_folderHandle.name}」`);
}

async function folderLoadAll() {
  if (!_folderHandle) { showToast('请先选文件夹'); return; }
  let n = 0;
  const tac = await folderReadJSON('tactic.json');
  if (tac) { localStorage.setItem(STORAGE_KEY, JSON.stringify(tac)); n++; }
  const lin = await folderReadJSON('lineups.json');
  if (lin) { localStorage.setItem(LINEUPS_KEY, JSON.stringify(lin)); n++; }
  const ch  = await folderReadJSON('crosshairs.json');
  if (ch)  { localStorage.setItem(CROSSHAIRS_KEY, JSON.stringify(ch)); n++; }
  const sf  = await folderReadJSON('skin-favs.json');
  if (sf)  { localStorage.setItem(SKIN_FAVS_KEY, JSON.stringify(sf)); n++; }
  showToast(`已读入 ${n} 个文件，即将刷新应用 …`);
  setTimeout(() => location.reload(), 800);
}

// 自动后台同步:每次 autosave 触发后顺手把数据写到文件夹(debounced 跟主 autosave 同步)
let _autoFolderTimer = null;
function autoFolderSync() {
  if (!_folderHandle) return;
  clearTimeout(_autoFolderTimer);
  _autoFolderTimer = setTimeout(() => {
    folderSaveAll().catch(() => {});
  }, 1500);
}

// ================= 🖐 全局拖拽接收(v65)=================
// 用户从 OS 桌面拖文件 → 自动识别处理:
//   .json 战术(payload.version/mapId) → importJson
//   .json lineup 库({"mapId":[...]}) → 合并到 lineups
//   .json 准星 / 皮肤收藏 → 合并
//   图片(png/jpg/webp) → 自动当自定义地图
function setupGlobalDrop() {
  const overlay = document.createElement('div');
  overlay.id = 'dropOverlay';
  overlay.className = 'drop-overlay hidden';
  overlay.innerHTML = `<div class="drop-overlay-inner">
    ${ic('download')}<b>松手就行</b>
    <p>战术、Lineup、准星、皮肤收藏的 JSON 会自己认出来；图片当成自定义地图</p>
  </div>`;
  document.body.appendChild(overlay);

  let dragDepth = 0;
  window.addEventListener('dragenter', e => {
    if (!e.dataTransfer || !e.dataTransfer.types.includes('Files')) return;
    dragDepth++;
    overlay.classList.remove('hidden');
    e.preventDefault();
  });
  window.addEventListener('dragover', e => {
    if (!e.dataTransfer || !e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  window.addEventListener('dragleave', e => {
    if (!e.dataTransfer || !e.dataTransfer.types.includes('Files')) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) overlay.classList.add('hidden');
  });
  window.addEventListener('drop', async e => {
    if (!e.dataTransfer || !e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
    e.preventDefault();
    dragDepth = 0;
    overlay.classList.add('hidden');
    const files = Array.from(e.dataTransfer.files);
    for (const f of files) await handleDroppedFile(f);
  });
}

async function handleDroppedFile(file) {
  const name = file.name.toLowerCase();
  // 图片 → 当自定义地图
  if (/^image\//.test(file.type) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(name)) {
    if (file.size > 6 * 1024 * 1024) { showToast(`图片超过 6 MB，压小一点再传：${file.name}`); return; }
    addCustomMapFromFile(file);
    return;
  }
  // JSON → 智能分流
  if (/\.json$/i.test(name) || file.type === 'application/json') {
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      // 战术 payload(有 mapId / rounds)
      if (data.mapId && Array.isArray(data.rounds)) {
        if (typeof importJson === 'function') importJson(text);
        else { localStorage.setItem(STORAGE_KEY, text); location.reload(); }
        return;
      }
      // Lineup 库({"mapId": [lineup,...]})
      if (typeof data === 'object' && !Array.isArray(data) && Object.values(data).some(v => Array.isArray(v) && v[0] && v[0].objects)) {
        const cur = loadAllLineups();
        let added = 0;
        for (const [mapId, arr] of Object.entries(data)) {
          if (!Array.isArray(arr)) continue;
          if (!cur[mapId]) cur[mapId] = [];
          for (const l of arr) {
            cur[mapId].push({ ...l, id: 'lu_' + Date.now() + '_' + Math.random().toString(36).slice(2,8) });
            added++;
          }
        }
        saveAllLineups(cur);
        refreshLineupList && refreshLineupList();
        showToast(`并进来 ${added} 条 Lineup`);
        return;
      }
      // 准星收藏(数组,每个含 code/name)
      if (Array.isArray(data) && data[0] && data[0].code && data[0].name) {
        const cur = loadCrosshairs();
        const merged = data.concat(cur);
        saveCrosshairs(merged);
        showToast(`并进来 ${data.length} 个准星`);
        return;
      }
      // 皮肤收藏(uuid 数组)
      if (Array.isArray(data) && data.every(x => typeof x === 'string')) {
        const cur = loadSkinFavs();
        data.forEach(u => cur.add(u));
        saveSkinFavs(cur);
        showToast(`并进来 ${data.length} 个皮肤收藏`);
        return;
      }
      showToast(`无法识别的 JSON 结构：${file.name}`);
    } catch (e) {
      showToast(`JSON 解析失败：${e.message}`);
    }
    return;
  }
  showToast(`不支持的文件类型：${file.name}`);
}

// ================= 🪜 顶栏下拉菜单(v66 布局哲学)=================
function setupHeaderMenus() {
  const wraps = document.querySelectorAll('.menu-wrap');
  wraps.forEach(w => {
    const trigger = w.querySelector('.menu-trigger');
    const drop = w.querySelector('.menu-dropdown');
    if (!trigger || !drop) return;
    trigger.addEventListener('click', e => {
      e.stopPropagation();
      // 关掉其它打开的
      document.querySelectorAll('.menu-dropdown.open').forEach(d => {
        if (d !== drop) {
          d.classList.remove('open');
          d.parentElement.querySelector('.menu-trigger')?.classList.remove('open');
        }
      });
      drop.classList.toggle('open');
      trigger.classList.toggle('open');
    });
    // 点 dropdown 里的按钮后自动关菜单
    drop.querySelectorAll('button').forEach(b => {
      b.addEventListener('click', () => {
        drop.classList.remove('open');
        trigger.classList.remove('open');
      });
    });
  });
  // outside click 关
  document.addEventListener('click', e => {
    if (!e.target.closest('.menu-wrap')) {
      document.querySelectorAll('.menu-dropdown.open').forEach(d => {
        d.classList.remove('open');
        d.parentElement.querySelector('.menu-trigger')?.classList.remove('open');
      });
    }
  });
}

// ================= ⌘K 命令面板(v67)=================
// 每条:g 分组、icon 图标或 img 小图、title、hint、kw 额外能搜到的词(英文名之类)、key 快捷键
const click = id => () => document.getElementById(id)?.click();
const CMDK_COMMANDS = () => [
  { g: '战术', icon: 'link', title: '分享链接', hint: '链接 / 嵌入代码', kw: 'share url iframe', run: click('shareBtn') },
  { g: '战术', icon: 'present', title: '演示模式', key: 'D', kw: 'demo present', run: click('demoBtn') },
  { g: '战术', icon: 'target', title: '战术模板', hint: `${TEMPLATES.length} 套，一键铺到画板`, kw: 'template pro', run: click('templatesBtn') },
  { g: '战术', icon: 'book', title: 'Playbook 手册', hint: '存多套战术，随时切', run: click('playbooksBtn') },
  { g: '战术', icon: 'download', title: '保存战术', hint: 'JSON 文件', kw: 'save export', run: click('exportJson') },
  { g: '战术', icon: 'upload', title: '读取战术', hint: 'JSON 文件', kw: 'load import open', run: click('importJson') },
  { g: '战术', icon: 'image', title: '当前回合存成图片', hint: 'PNG', kw: 'export screenshot', run: click('exportPng') },
  { g: '战术', icon: 'collage', title: '全回合拼成一张图', hint: 'PNG', kw: 'export', run: click('exportPngAll') },
  { g: '战术', icon: 'doc', title: '导出战术手册', hint: 'Markdown', kw: 'export md', run: click('exportMdBtn') },
  { g: '资料', icon: 'crosshair', title: '准星', hint: `${CH_PRESETS.length} 个职业预设`, kw: 'crosshair', run: click('crosshairBtn') },
  { g: '资料', icon: 'book-open', title: '攻略中心', hint: '报点、技能、武器、段位、术语', kw: 'guide callout', run: click('guideBtn') },
  { g: '资料', icon: 'gem', title: '皮肤库', hint: skinsReady() ? `${countRealSkins()} 款` : '', kw: 'skin', run: click('skinsBtn') },
  { g: '资料', icon: 'bag', title: '每日商城', hint: '模拟，4 件', kw: 'shop store', run: click('shopBtn') },
  { g: '工具', icon: 'sparkle', title: '问 AI 教练', key: 'J', kw: 'ai coach', run: () => openFloatingAi() },
  { g: '工具', icon: 'sliders', title: '工具集', hint: '统计、计时、RR、经济、对比、热力图', kw: 'tools stats rr heatmap', run: click('statsBtn') },
  { g: '工具', icon: 'timer', title: 'Spike 倒计时', hint: '1:40 / 0:45', kw: 'timer', run: click('spikeBtn') },
  { g: '工具', icon: 'grid', title: '网格对齐', hint: '开 / 关', kw: 'grid snap', run: click('gridBtn') },
  { g: '工具', icon: 'layers', title: '图层显隐', hint: '7 类', kw: 'layer', run: () => document.getElementById('layersPanel').classList.remove('hidden') },
  { g: '工具', icon: 'tag', title: '报点名称', hint: '开 / 关', kw: 'callouts', run: click('toggleCallouts') },
  { g: '工具', icon: 'cloud', title: '云同步', hint: 'GitHub Gist', kw: 'sync', run: click('cloudSyncBtn') },
  { g: '工具', icon: 'drive', title: '本地文件夹', hint: '改完自动写进去', kw: 'folder sync', run: click('folderSyncBtn') },
  { g: '工具', icon: 'globe', title: '战术广场', hint: '导入别人的 Lineup', kw: 'community gist', run: click('communityBtn') },
  { g: '工具', icon: 'keyboard', title: '快捷键小卡', hint: '钉在角上', kw: 'cheatsheet shortcut', run: () => document.getElementById('cheatsheet')?.classList.toggle('hidden') },
  { g: '工具', icon: 'help', title: '快捷键和说明', key: '?', kw: 'help', run: () => document.getElementById('helpModal')?.classList.remove('hidden') },
  { g: '地图', icon: 'compass', title: '选地图', hint: '看着图选', kw: 'map', run: openMapPicker },
  ...state.maps.map(m => ({ g: '地图', img: mapImg(m), shape: true, title: nameOf(m), hint: m.isCustom ? '自己上传的' : nameOf(m) === m.displayName ? '' : m.displayName, kw: m.displayName + ' map', run: () => switchMap(m.uuid) })),
  { g: '地图', icon: 'map-plus', title: '上传自己的地图', hint: 'PNG / JPG', kw: 'custom upload', run: click('customMapBtn') },
  ...state.agents.map(a => ({
    g: '放特工', img: agentIconURL(a), title: nameOf(a), hint: roleLabel(a) + (nameOf(a) !== a.displayName ? ' · ' + a.displayName : ''), kw: `${a.displayName} ${agentZh(a.displayName)} ${roleOf(a)} agent`,
    run: () => addAgentToken(a, canvas.getWidth() / 2, canvas.getHeight() / 2),
  })),
  ...CH_PRESETS.map(p => ({ g: '职业准星', icon: 'crosshair', title: p.name, kw: 'crosshair pro 准星', run: () => { click('crosshairBtn')(); pickCrosshair(p.code, p.name); } })),
  ...[['zh-CN', '中文'], ['en-US', 'English'], ['ja-JP', '日本語'], ['ko-KR', '한국어'], ['vi-VN', 'Tiếng Việt']].map(([l, n]) => ({
    g: '语言', icon: 'type', title: n, hint: l, kw: 'language 语言', run: () => { const s = document.getElementById('langSelect'); s.value = l; s.dispatchEvent(new Event('change')); },
  })),
  // 当前地图的 Lineup:几百条,只在搜的时候出来
  ...getCurrentMapLineups().map(lu => {
    const m = luMeta(lu);
    return { g: 'Lineup', deep: true, img: m.agent ? (m.ability ? abilityIconURL(m.agent, m.ability) : agentIconURL(m.agent)) : '', icon: 'route', title: m.pub ? luWhat(m) || lu.name : lu.name, hint: luRoute(m) || (m.agent ? nameOf(m.agent) : ''), kw: `${lu.name} ${m.agent ? m.agent.displayName : ''} ${m.ability ? m.ability.displayName : ''} ${m.side} lineup`, run: () => applyLineup(lu) };
  }),
];

let _cmdkAll = [];
let _cmdkFiltered = [];
let _cmdkSelIdx = 0;

function openCmdk() {
  _cmdkAll = CMDK_COMMANDS();
  _cmdkFiltered = _cmdkAll.filter(c => !c.deep);
  _cmdkSelIdx = 0;
  const modal = document.getElementById('cmdkModal');
  modal.classList.remove('hidden');
  const input = document.getElementById('cmdkInput');
  input.value = '';
  renderCmdkList();
  document.getElementById('cmdkList').scrollTop = 0;
  if (!isCompact()) setTimeout(() => input.focus(), 30);   // 手机上先给看清单,别一打开就弹键盘
}
function closeCmdk() {
  document.getElementById('cmdkModal')?.classList.add('hidden');
}
function renderCmdkList() {
  const list = document.getElementById('cmdkList');
  if (!list) return;
  if (_cmdkFiltered.length === 0) {
    list.innerHTML = '<div class="cmdk-empty">没搜到。试试特工、地图或技能的名字，中英文都行</div>';
    return;
  }
  let group = '';
  list.innerHTML = _cmdkFiltered.slice(0, 160).map((c, i) => `${c.g !== group ? `<div class="cmdk-group">${group = c.g}</div>` : ''}
    <div class="cmdk-item ${i === _cmdkSelIdx ? 'active' : ''}" data-i="${i}">
      <span class="cmdk-icon ${c.shape ? 'shape' : ''}">${c.img ? `<img src="${c.img}" alt="" loading="lazy">` : ic(c.icon)}</span>
      <span class="cmdk-title">${escapeHTML(c.title)}</span>
      <span class="cmdk-hint">${escapeHTML(c.hint || '')}</span>${c.key ? `<kbd>${c.key}</kbd>` : ''}
    </div>`).join('');
  list.querySelectorAll('.cmdk-item').forEach(el => {
    el.addEventListener('click', () => {
      _cmdkSelIdx = +el.dataset.i;
      execCmdkSelection();
    });
    el.addEventListener('mouseenter', () => {
      _cmdkSelIdx = +el.dataset.i;
      list.querySelectorAll('.cmdk-item').forEach(x => x.classList.toggle('active', x === el));
    });
  });
}
function moveCmdk(d) {
  const items = [...document.querySelectorAll('#cmdkList .cmdk-item')];
  if (!items.length) return;
  _cmdkSelIdx = Math.max(0, Math.min(items.length - 1, _cmdkSelIdx + d));
  items.forEach((el, i) => el.classList.toggle('active', i === _cmdkSelIdx));
  items[_cmdkSelIdx].scrollIntoView({ block: 'nearest' });    // 以前往下按过一屏,选中的那条就看不见了
}
function execCmdkSelection() {
  const cmd = _cmdkFiltered[_cmdkSelIdx];
  closeCmdk();
  if (cmd && typeof cmd.run === 'function') cmd.run();
}
function setupCmdk() {
  // ⌘K / Ctrl+K
  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (k === 'k' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      openCmdk();
    }
  });
  const modal = document.getElementById('cmdkModal');
  if (!modal) return;
  modal.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', closeCmdk));
  document.getElementById('moreBtn').addEventListener('click', openCmdk);
  document.getElementById('shareTopBtn').addEventListener('click', onShareClick);
  const input = document.getElementById('cmdkInput');
  if (input) {
    input.addEventListener('input', e => {
      const q = (e.target.value || '').trim().toLowerCase();
      _cmdkFiltered = q
        ? (() => {    // 按空格分词,每个词都要有;名字对上的排在前面
            const ws = q.split(/\s+/), hay = c => [c.title, c.hint, c.kw, c.g].filter(Boolean).join(' ').toLowerCase();
            const hits = _cmdkAll.filter(c => { const h = hay(c); return ws.every(w => h.includes(w)); });
            const rank = c => (c.title.toLowerCase().startsWith(q) || (c.kw || '').toLowerCase().startsWith(q) ? 0 : c.title.toLowerCase().includes(q) ? 1 : 2) + (c.deep ? 3 : 0);
            const best = {};
            hits.forEach(c => { best[c.g] = Math.min(best[c.g] ?? 9, rank(c)); });
            return hits.map((c, i) => [c, i]).sort(([a, i], [b, j]) => best[a.g] - best[b.g] || (a.g === b.g ? rank(a) - rank(b) : 0) || i - j).map(x => x[0]);
          })()
        : _cmdkAll.filter(c => !c.deep);
      _cmdkSelIdx = 0;
      renderCmdkList();
    });
    input.addEventListener('keydown', e => {
      if (e.key === 'Escape') { closeCmdk(); e.preventDefault(); }
      else if (e.key === 'Enter') { execCmdkSelection(); e.preventDefault(); }
      else if (e.key === 'ArrowDown') {
        moveCmdk(1); e.preventDefault();
      } else if (e.key === 'ArrowUp') {
        moveCmdk(-1); e.preventDefault();
      }
    });
  }
}

// ================= 📐 Snap-to-grid(v70)=================
let _snapGrid = false;
function setupSnapGrid() {
  const btn = document.getElementById('gridBtn');
  if (!btn) return;
  btn.addEventListener('click', () => {
    _snapGrid = !_snapGrid;
    btn.classList.toggle('snap-on', _snapGrid);
    document.body.classList.toggle('snap-grid', _snapGrid);
    showToast(_snapGrid ? '网格对齐：开' : '网格对齐：关');
  });
  // 拖动时实时 snap + 智能对齐辅助线(v71)
  canvas.on('object:moving', e => {
    const o = e.target;
    if (!o || !o.data || o.data.type === 'callout' || o.data.type === 'trail') return;
    if (_snapGrid) {
      o.left = Math.round(o.left / SNAP_SIZE) * SNAP_SIZE;
      o.top  = Math.round(o.top  / SNAP_SIZE) * SNAP_SIZE;
    }
    drawAlignGuides(o);
  });
  canvas.on('mouse:up', clearAlignGuides);
}

// 智能对齐辅助线(v71) — 拖动时找出 ±5px 内的其它棋子,显示一条线并轻轻吸过去
const ALIGN_THRESHOLD = 5;
let _alignGuides = [];
function drawAlignGuides(active) {
  clearAlignGuides();
  if (!active) return;
  // 全部按中心比。棋子本来就是按中心定位的,以前又加了一次半宽,线画在棋子边上、大小不同的还会吸偏
  const me = active.getCenterPoint();
  let snapX = null, snapY = null;
  for (const o of canvas.getObjects()) {
    if (o === active || !o.data || ['callout', 'trail', 'label', 'align-guide'].includes(o.data.type)) continue;
    const c = o.getCenterPoint();
    if (Math.abs(me.x - c.x) < ALIGN_THRESHOLD) snapX = c.x;
    if (Math.abs(me.y - c.y) < ALIGN_THRESHOLD) snapY = c.y;
  }
  const guide = pts => {
    const line = new fabric.Line(pts, { stroke: 'rgba(255,255,255,0.75)', strokeWidth: 1, selectable: false, evented: false, strokeDashArray: [3, 4], data: { type: 'align-guide' } });
    canvas.add(line);
    _alignGuides.push(line);
  };
  if (snapX != null) { guide([snapX, 0, snapX, canvas.getHeight()]); active.left += snapX - me.x; }
  if (snapY != null) { guide([0, snapY, canvas.getWidth(), snapY]); active.top += snapY - me.y; }
}
function clearAlignGuides() {
  _alignGuides.forEach(g => canvas.remove(g));
  _alignGuides = [];
}

// ================= 📄 战术 Markdown 导出(v76)=================
// 把当前战术 + 全部回合 + lineup + 标签 / 备注 整理成 markdown 文本
// 方便发到 Discord / 群文档 / 写文章 / 战队 wiki
function exportTacticMarkdown() {
  const payload = getCurrentTacticPayload();
  if (!payload.mapId) { showToast('当前没有战术可导出'); return; }
  const map = state.maps.find(m => m.uuid === payload.mapId);
  const mapName = map ? nameOf(map) : payload.mapId;
  const lines = [];
  lines.push(`# 战术手册 · ${mapName}`);
  lines.push('');
  lines.push(`生成于：${new Date().toLocaleString()}`);
  lines.push(`回合数：${(payload.rounds || []).length}`);
  lines.push(`地图：${mapName}`);
  lines.push('');
  lines.push('## 回合详情');
  lines.push('');
  (payload.rounds || []).forEach((r, i) => {
    lines.push(`### 回合 ${i + 1} · ${r.name || '未命名'}`);
    if (r.note) lines.push(`> 📝 ${r.note}`);
    lines.push('');
  });
  // Lineup 库(当前地图)
  const lineups = (loadAllLineups()[payload.mapId] || []);
  if (lineups.length > 0) {
    lines.push(`## 配套 Lineup 库（${lineups.length} 个）`);
    lines.push('');
    lineups.forEach(lu => {
      const star = lu.starred ? '⭐ ' : '';
      const type = lu.type ? `[${lu.type}]` : '';
      const site = lu.site ? `[${lu.site}]` : '';
      const diff = lu.difficulty ? `${'★'.repeat(lu.difficulty)}${'☆'.repeat(5 - lu.difficulty)}` : '';
      lines.push(`- ${star}**${lu.name}** ${type} ${site} ${diff}`);
      if (lu.agent) lines.push(`  - 特工：${lu.agent.name} (${lu.agent.role})`);
      if (lu.ability) lines.push(`  - 技能：${lu.ability.slot} / ${lu.ability.name}`);
      if (lu.description) lines.push(`  - 说明：${lu.description}`);
      if (lu.videoUrl) lines.push(`  - 视频：${lu.videoUrl}`);
      if (Array.isArray(lu.tags) && lu.tags.length) lines.push(`  - 标签：${lu.tags.map(t => '#' + t).join(' ')}`);
    });
    lines.push('');
  }
  lines.push('---');
  lines.push(`由 [Valoplant 战术板](${APP_URL}) 生成`);
  const md = lines.join('\n');
  const blob = new Blob([md], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tactic-${mapName}-${Date.now()}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('战术手册已下载');
}

// ================= 📕 Playbook 战术手册(v74)=================
// 一份 playbook = 命名 + 战术 JSON(对象 = 整个 STORAGE_KEY 内容)
// 数组持久化在 localStorage 'valoplant-playbooks-v1'
// 切换 playbook = 替换 STORAGE_KEY + reload
const PLAYBOOKS_KEY = 'valoplant-playbooks-v1';

function loadPlaybooks() {
  try { return JSON.parse(localStorage.getItem(PLAYBOOKS_KEY) || '[]'); } catch { return []; }
}
function savePlaybooks(list) {
  try { localStorage.setItem(PLAYBOOKS_KEY, JSON.stringify(list)); } catch (e) { console.warn(e); }
}
function getCurrentTacticPayload() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch { return {}; }
}

function setupPlaybooks() {
  const btn = document.getElementById('playbooksBtn');
  if (btn) btn.addEventListener('click', openPlaybooksDialog);
}

function openPlaybooksDialog() {
  const books = loadPlaybooks();
  const row = (b, i) => {
    const m = state.maps.find(x => x.uuid === b.mapId), n = ((b.payload && b.payload.rounds) || []).length, thumb = ((b.payload && b.payload.rounds) || []).map(r => r.thumbnail).find(Boolean);
    const [a, c] = mapLight(m);
    return `<div class="pb-card" style="--a:${a};--b:${c}">
      <button type="button" class="pb-open" data-open="${i}">
        <span class="pb-thumb">${thumb ? `<img src="${thumb}" alt="">` : m ? `<img class="map-shape" src="${mapImg(m)}" alt="">` : ''}</span>
        <span class="pb-cap"><b>${escapeHTML(b.name)}</b><small>${escapeHTML((m ? nameOf(m) : b.mapName) || '?')} · ${n} 回合${b.savedAt ? ' · ' + new Date(b.savedAt).toLocaleDateString() : ''}</small></span>
      </button>
      <span class="pb-act"><button type="button" class="x-btn" data-fork="${i}" title="克隆一份独立编辑" aria-label="克隆一份">${ic('fork')}</button><button type="button" class="x-btn" data-del="${i}" title="删除" aria-label="删除">${ic('trash')}</button></span>
    </div>`;
  };
  const d = openSheet({
    title: 'Playbook 手册', cls: 'sheet-pb', lead: '把整套战术（全部回合）存成一本，随时切回来。',
    body: books.length ? `<div class="pb-grid">${books.map(row).join('')}</div>` : `<div class="empty">${ic('book')}<b>还没有存过</b><p>先把现在这套存成第一本。</p></div>`,
    foot: `${books.length > 1 ? '<button class="btn btn-quiet" type="button" data-op="clear">全部清空</button>' : ''}<span class="grow"></span><button class="btn btn-main" type="button" data-op="new">把现在这套存进来</button>`,
  });
  const put = (list, msg) => { savePlaybooks(list); d.close(); openPlaybooksDialog(); showToast(msg, { action: '撤销', run: () => { savePlaybooks(books); document.querySelector('.sheet-pb')?.close(); openPlaybooksDialog(); } }); };
  d.addEventListener('click', e => {
    const q = k => { const el = e.target.closest(`[data-${k}]`); return el ? +el.dataset[k] : -1; };
    if (q('open') >= 0) { d.close(); loadPlaybook(books[q('open')]); }
    else if (q('fork') >= 0) { d.close(); forkPlaybook(books[q('fork')]); }
    else if (q('del') >= 0) { const i = q('del'); put(books.filter((_, k) => k !== i), `删掉了「${books[i].name}」`); }
    else if (e.target.closest('[data-op="new"]')) { d.close(); savePlaybookFromCurrent(); }
    else if (e.target.closest('[data-op="clear"]')) put([], `清空了 ${books.length} 本`);
  });
}

async function savePlaybookFromCurrent() {
  const payload = getCurrentTacticPayload();
  if (!payload.mapId) { showToast('当前没有战术可保存'); return; }
  const map = state.maps.find(m => m.uuid === payload.mapId);
  const defaultName = `${map ? nameOf(map) : '?'} - ${new Date().toLocaleString().slice(5, 16)}`;
  const r = await askForm({ title: '给这本起个名字', fields: [{ name: 'name', label: '', value: defaultName }] });
  if (!r) return;
  const trimmed = r.name.trim() || defaultName;
  const books = loadPlaybooks();
  books.unshift({
    id: 'pb_' + Date.now().toString(36),
    name: trimmed,
    mapId: payload.mapId,
    mapName: map ? nameOf(map) : '',
    payload,
    savedAt: Date.now(),
  });
  savePlaybooks(books);
  showToast(`存好了：${trimmed}`);
}

async function loadPlaybook(book) {
  if (!book || !book.payload) return;
  if (!await askConfirm(`换成「${book.name}」？`, { detail: '现在画板上这套会被换掉。想留着的话，先把它也存成一本。', ok: '换过去' })) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(book.payload));
    showToast(`正在加载「${book.name}」…`);
    setTimeout(() => location.reload(), 600);
  } catch (e) {
    showToast('加载失败：' + e.message);
  }
}

// 🍴 Fork:克隆已有 Playbook 成新一本(独立编辑,不动原版)v75
async function forkPlaybook(src) {
  if (!src || !src.payload) return;
  const r = await askForm({ title: `从「${src.name}」克隆一份`, lead: '新的这本单独编辑，不影响原来那本。', fields: [{ name: 'name', label: '', value: src.name + '（副本）' }], ok: '克隆' });
  if (!r) return;
  const trimmed = r.name.trim() || (src.name + '（副本）');
  const books = loadPlaybooks();
  // 深拷贝 payload + 给所有 round 重生成 id 避免冲突
  const cloned = JSON.parse(JSON.stringify(src.payload));
  if (Array.isArray(cloned.rounds)) {
    cloned.rounds = cloned.rounds.map(r => ({ ...r, id: Date.now() + Math.random() }));
  }
  books.unshift({
    id: 'pb_' + Date.now().toString(36),
    name: trimmed,
    mapId: src.mapId,
    mapName: src.mapName,
    payload: cloned,
    forkedFrom: src.id,
    savedAt: Date.now(),
  });
  savePlaybooks(books);
  showToast(`克隆好了：${trimmed}`);
}

// ================= 🔖 Token 自定义文字标签(v73)=================
// 给任意 token 加 floating label(e.g. "Anchor" / "Lurker" / "Entry")
// 数据存在 t.data.label,渲染为一个独立的 fabric.Text 紧贴在 token 上方,通过 uid 关联
async function setObjectLabel(obj) {
  if (!obj) return;
  const existing = (obj.data && obj.data.label) || '';
  const r = await askForm({ title: '文字标签', lead: '挂在棋子头上，跟着它走。留空就是去掉。', fields: [{ name: 'text', label: '', value: existing, chips: ['Entry', 'Trade', 'Lurker', 'Anchor', 'Hold'] }], ok: '好' });
  if (!r) return;
  if (!obj.data) obj.data = {};
  const trimmed = r.text.trim();
  obj.data.label = trimmed;
  removeObjectLabel(obj);
  if (trimmed) {
    createObjectLabel(obj);
  }
  canvas.requestRenderAll();
  recordState();
}

function createObjectLabel(obj) {
  const uid = obj.data && obj.data.uid;
  if (!uid || !obj.data.label) return;
  const label = new fabric.Text(obj.data.label, {
    ...labelSpot(obj),
    originX: 'center', originY: 'center',
    fontSize: 11, fontFamily: 'sans-serif', fontWeight: '700',
    fill: '#fbbf24',
    stroke: '#0a0e14', strokeWidth: 2.5, paintFirst: 'stroke',
    selectable: false, evented: false,
    data: { type: 'label', forUid: uid },
  });
  canvas.add(label);
  // 跟随移动
  obj.on('moving', () => syncLabel(obj, label));
  obj.on('rotating', () => syncLabel(obj, label));
  obj.on('scaling', () => syncLabel(obj, label));
  obj.on('removed', () => canvas.remove(label));
}

// 标签挂在棋子正上方。棋子是按中心定位的,以前按左上角算,标签会歪到右边、压在棋子上
function labelSpot(obj) {
  const r = obj.getBoundingRect(true, true);
  return { left: r.left + r.width / 2, top: r.top - 8 };
}
function syncLabel(obj, label) {
  if (!label || !obj) return;
  label.set(labelSpot(obj));
  label.setCoords();
}

function removeObjectLabel(obj) {
  const uid = obj.data && obj.data.uid;
  if (!uid) return;
  canvas.getObjects().filter(o => o.data && o.data.type === 'label' && o.data.forUid === uid)
    .forEach(o => canvas.remove(o));
}

// snapshot 还原时重建 label
function restoreLabelsAfterSnapshot() {
  canvas.getObjects().forEach(o => {
    if (o.data && o.data.label && o.data.type !== 'label') {
      // 防止重复创建
      const uid = o.data.uid;
      if (uid && !canvas.getObjects().some(x => x.data && x.data.type === 'label' && x.data.forUid === uid)) {
        createObjectLabel(o);
      }
    }
  });
}

// ================= 🧭 鼠标实时坐标(v72)=================
function setupCoordOverlay() {
  const el = document.getElementById('canvasCoord');
  if (!el || !canvas) return;
  canvas.on('mouse:move', e => {
    const p = canvas.getPointer(e.e);
    const w = canvas.getWidth(), h = canvas.getHeight();
    // 归一化坐标(0-1)便于跟模板 / lineup 对照
    const nx = (p.x / w).toFixed(3);
    const ny = (p.y / h).toFixed(3);
    el.classList.remove('hidden');
    const near = calloutLabel(calloutNear(state.currentMap, [+nx, +ny]));    // 指着的是哪个报点
    el.innerHTML = `
      ${near ? `<b>${escapeHTML(near)}</b><span class="cc-sep">·</span>` : ''}<span class="cc-label">px</span>${Math.round(p.x)},${Math.round(p.y)}
      <span class="cc-sep">·</span>
      <span class="cc-label">norm</span>${nx},${ny}
    `;
  });
  canvas.on('mouse:out', () => el.classList.add('hidden'));
}

// ================= 🎁 Onboarding 欢迎引导(v80)=================
const WELCOME_SEEN_KEY = 'valoplant-welcome-seen-v1';
function setupWelcome() {
  const modal = document.getElementById('welcomeModal');
  if (!modal) return;
  // 第一次访问 + 没保存战术 + 没 lineup 时弹出
  const seen = localStorage.getItem(WELCOME_SEEN_KEY);
  const hasTactic = localStorage.getItem(STORAGE_KEY);
  if (!seen && !hasTactic) {
    setTimeout(() => modal.classList.remove('hidden'), 800);
  }
  fillWelcomeStats(modal);
  modal.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', closeWelcome));
  document.getElementById('welcomeStart')?.addEventListener('click', closeWelcome);
  modal.querySelectorAll('.welcome-card').forEach(card => {
    card.addEventListener('click', () => {
      const action = card.dataset.action;
      closeWelcome();
      setTimeout(() => {
        if (action === 'templates') document.getElementById('templatesBtn')?.click();
        else if (action === 'crosshair') document.getElementById('crosshairBtn')?.click();
        else if (action === 'cmdk') openCmdk();
      }, 200);
    });
  });
}
function closeWelcome() {
  document.getElementById('welcomeModal')?.classList.add('hidden');
  localStorage.setItem(WELCOME_SEEN_KEY, '1');
}
// 欢迎弹窗里的数字一律现数,不写死(以前写死的「v100 / 25 个 AI 工具」早就对不上了)
function fillWelcomeStats(modal) {
  const set = (key, val) => modal.querySelectorAll(`[data-stat="${key}"]`).forEach(el => { el.textContent = val; });
  const verified = TEMPLATES.filter(tpl => tpl.verified);
  set('version', getAppVersion());
  set('verified', verified.length);
  set('verifiedMaps', new Set(verified.map(tpl => tpl.map)).size);
  set('presets', CH_PRESETS.length);
  set('maps', state.maps.filter(m => !m.isCustom).length);
  set('agents', state.agents.length);
  set('tools', getAiToolDecls()[0].functionDeclarations.length);
  set('langs', Object.keys(I18N).length);
  loadPublicLineupSeed().then(byMap => {
    set('lineups', Object.values(byMap).reduce((sum, list) => sum + list.length, 0).toLocaleString('en-US'));
  });
}

init();
