const DB_NAME = 'comic-maker-db';
const DB_VERSION = 1;
const STORE_NAME = 'workspace';
const STORAGE_KEY = 'topoloni-ko-project';
const PUBLISH_TARGET = { owner: 'ferdinandofiorentino93-svg', repo: 'Topoloni-K.O.', branch: 'main', manifest: 'chapters/index.json' };
const GITHUB_API = `https://api.github.com/repos/${PUBLISH_TARGET.owner}/${PUBLISH_TARGET.repo}`;
const MAX_ARCHIVE_BYTES = 80 * 1024 * 1024;
const MAX_PAGE_BYTES = 20 * 1024 * 1024;
const MAX_REFERENCE_BYTES = 12 * 1024 * 1024;
const MAX_REFERENCES_PER_PAGE = 8;

const defaultState = () => ({
  title: 'Topoloni K.O.',
  chapter: 'Capitolo 1',
  pages: [],
  selectedId: null,
  activeTab: 'page'
});
let state = defaultState();
let draggedId = null;
let saveTimer = null;
let toastTimer = null;
let publishBusy = false;
let deferredInstallPrompt = null;
let inspectorFoldPageId = null;

const $ = (selector) => document.querySelector(selector);
const pageListEl = $('#pageList');
const inspectorEl = $('#inspectorContent');

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function readSavedProject() {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(STORAGE_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch (error) {
    console.warn('IndexedDB non disponibile:', error);
    return null;
  }
}
async function persistProject() {
  try {
    const db = await openDatabase();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(state, STORAGE_KEY);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    $('#saveStatus').textContent = 'Salvato in questo browser';
  } catch (error) {
    $('#saveStatus').textContent = 'Salvataggio non riuscito — esporta un backup';
    console.error(error);
  }
}
function scheduleSave() {
  $('#saveStatus').textContent = 'Salvataggio…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persistProject, 250);
}
function showToast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

function isAppInstalled() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}
function updateInstallButton() {
  const button = $('#installButton');
  if (!button) return;
  if (isAppInstalled()) {
    button.textContent = '✓ App installata';
    button.disabled = true;
    button.title = 'Comic-Maker è già installata su questo dispositivo';
  } else {
    button.textContent = '⇩ Installa app';
    button.disabled = false;
    button.title = deferredInstallPrompt ? 'Installa Comic-Maker' : 'Mostra come installare Comic-Maker sul telefono';
  }
}
function installInstructionsMarkup() {
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  if (isIOS) {
    return `<div class="install-step"><span>01</span><div><strong>Apri in Safari</strong><p>Se stai visualizzando questa pagina in un browser incorporato, aprila prima in Safari.</p></div></div>
      <div class="install-step"><span>02</span><div><strong>Tocca Condividi</strong><p>Usa il pulsante Condividi nella barra del browser.</p></div></div>
      <div class="install-step"><span>03</span><div><strong>Aggiungi alla schermata Home</strong><p>Scegli “Aggiungi alla schermata Home” e conferma. Quando disponibile, mantieni attiva l'opzione per aprire come app web.</p></div></div>`;
  }
  if (isAndroid) {
    return `<div class="install-step"><span>01</span><div><strong>Apri il menu del browser</strong><p>In Chrome tocca ⋮ in alto a destra; in Samsung Internet apri il menu ☰.</p></div></div>
      <div class="install-step"><span>02</span><div><strong>Scegli Installa app</strong><p>In alternativa usa “Aggiungi a schermata Home”. Il nome può variare in base al browser.</p></div></div>
      <div class="install-step"><span>03</span><div><strong>Conferma</strong><p>L'icona Comic-Maker apparirà tra le app del telefono.</p></div></div>`;
  }
  return `<div class="install-step"><span>01</span><div><strong>Apri il menu del browser</strong><p>Cerca “Installa app”, “Installa questo sito come app” o “Aggiungi alla schermata Home”.</p></div></div>
    <div class="install-step"><span>02</span><div><strong>Conferma l'installazione</strong><p>Comic-Maker si aprirà in una finestra dedicata.</p></div></div>`;
}
function openInstallDialog() {
  $('#installPlatformNote').innerHTML = installInstructionsMarkup();
  $('#installPromptButton').classList.toggle('hidden', !deferredInstallPrompt);
  $('#installModal').classList.remove('hidden');
}
async function requestInstall() {
  if (isAppInstalled()) {
    showToast('Comic-Maker è già installata su questo dispositivo');
    return;
  }
  if (deferredInstallPrompt) {
    const promptEvent = deferredInstallPrompt;
    deferredInstallPrompt = null;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice && choice.outcome === 'accepted') {
        $('#installModal').classList.add('hidden');
        showToast('Installazione avviata');
      } else {
        openInstallDialog();
      }
    } catch (error) {
      openInstallDialog();
    }
    updateInstallButton();
    return;
  }
  openInstallDialog();
}
function uid() { return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`; }
function selectedPage() { return state.pages.find(page => page.id === state.selectedId) || null; }
function pageLabel(page, index) { return page.title?.trim() || `Tavola ${String(index + 1).padStart(2, '0')}`; }
function escapeHTML(value = '') { return String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char])); }
function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
function imageDimensions(dataUrl) {
  return new Promise(resolve => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => resolve({ width: 0, height: 0 });
    image.src = dataUrl;
  });
}

function createPage(data = {}) {
  const page = {
    id: uid(),
    title: '',
    chapter: state.chapter,
    imageData: null,
    imageName: '',
    imageType: '',
    width: 0,
    height: 0,
    layout: 'cinematic',
    panelCount: 3,
    script: '',
    notes: '',
    promptIdea: '',
    promptBeat: 'action',
    promptShot: 'Campo medio',
    promptComposition: 'Diagonale dinamica',
    promptEmotion: '',
    promptContinuity: '',
    promptStyle: '',
    references: [],
    promptBrief: '',
    ...data
  };
  state.pages.push(page);
  state.selectedId = page.id;
  state.activeTab = 'page';
  render();
  scheduleSave();
  return page;
}
async function importImages(fileList) {
  const files = [...fileList].filter(file => file.type.startsWith('image/'));
  if (!files.length) return;
  const selected = selectedPage();
  let targetDraftId = selected && !selected.imageData ? selected.id : null;
  for (const file of files) {
    const imageData = await fileToDataURL(file);
    const dims = await imageDimensions(imageData);
    const targetDraft = targetDraftId ? state.pages.find(page => page.id === targetDraftId) : null;
    const imageDetails = {
      imageData,
      imageName: file.name,
      imageType: file.type || 'image/png',
      width: dims.width,
      height: dims.height
    };
    if (targetDraft) {
      updatePage(targetDraft.id, {
        ...imageDetails,
        title: targetDraft.title?.trim() || file.name.replace(/\.[^.]+$/, '')
      });
      targetDraftId = null;
    } else {
      createPage({ ...imageDetails, title: file.name.replace(/\.[^.]+$/, '') });
    }
  }
  showToast(`${files.length} tavol${files.length === 1 ? 'a importata' : 'e importate'}`);
}

async function importReferenceImages(fileList) {
  const page = selectedPage();
  if (!page) { showToast('Crea o seleziona prima una tavola'); return; }
  const files = [...fileList].filter(file => file.type.startsWith('image/'));
  if (!files.length) { showToast('Seleziona file immagine'); return; }
  const references = [...(page.references || [])];
  let added = 0;
  let rejected = 0;
  for (const file of files) {
    if (references.length >= MAX_REFERENCES_PER_PAGE || file.size > MAX_REFERENCE_BYTES) { rejected += 1; continue; }
    try {
      const imageData = await fileToDataURL(file);
      const dims = await imageDimensions(imageData);
      if (!dims.width || !dims.height) { rejected += 1; continue; }
      references.push({id:uid(),kind:'character',label:file.name.replace(/\.[^.]+$/,''),notes:'',imageData,imageName:file.name,imageType:file.type || 'image/png',width:dims.width,height:dims.height});
      added += 1;
    } catch (error) { console.warn('Reference non importata:',file.name,error); rejected += 1; }
  }
  if (added) updatePage(page.id,{references,promptBrief:''});
  const suffix = rejected ? ' · ' + rejected + ' non importate (max 12 MB ciascuna e 8 reference per tavola)' : '';
  showToast(added ? added + ' reference aggiunte' + suffix : 'Nessuna reference aggiunta' + suffix);
}
function updatePage(id, changes) {
  const index = state.pages.findIndex(page => page.id === id);
  if (index < 0) return;
  state.pages[index] = { ...state.pages[index], ...changes };
  render();
  scheduleSave();
}
function movePage(id, offset) {
  const index = state.pages.findIndex(page => page.id === id);
  const target = index + offset;
  if (index < 0 || target < 0 || target >= state.pages.length) return;
  const [page] = state.pages.splice(index, 1);
  state.pages.splice(target, 0, page);
  state.selectedId = id;
  render();
  scheduleSave();
}
function deleteSelectedPage() {
  const page = selectedPage();
  if (!page) return;
  if (!confirm(`Eliminare "${pageLabel(page, state.pages.indexOf(page))}" dalla sequenza?`)) return;
  const index = state.pages.indexOf(page);
  state.pages.splice(index, 1);
  state.selectedId = state.pages[Math.min(index, state.pages.length - 1)]?.id || null;
  render();
  scheduleSave();
  showToast('Tavola eliminata');
}

function renderPageList() {
  $('#pageCount').textContent = `${state.pages.length} PAG.`;
  pageListEl.innerHTML = state.pages.map((page, index) => `
    <button class="page-item ${page.id === state.selectedId ? 'active' : ''}" data-page-id="${page.id}" draggable="true" aria-label="Seleziona ${escapeHTML(pageLabel(page,index))}">
      <span class="page-thumb">${page.imageData ? `<img src="${page.imageData}" alt="" />` : String(index + 1).padStart(2,'0')}</span>
      <span class="page-item-copy"><strong>${escapeHTML(pageLabel(page,index))}</strong><small>${page.imageData ? 'TAVOLA ILLUSTRATA' : 'BOZZA'} · ${page.panelCount} VIGN.</small></span>
      <span class="drag-grip">⠿</span>
    </button>`).join('');
}
function renderCanvas() {
  const page = selectedPage();
  const empty = !page;
  $('#emptyState').classList.toggle('hidden', !empty);
  $('#canvasImage').classList.add('hidden');
  $('#pagePlaceholder').classList.add('hidden');
  $('#moveUp').disabled = empty || state.pages.indexOf(page) === 0;
  $('#moveDown').disabled = empty || state.pages.indexOf(page) === state.pages.length - 1;
  $('#deletePage').disabled = empty;
  ['moveUp','moveDown','deletePage'].forEach(id => { const el = $(`#${id}`); el.style.opacity = el.disabled ? '.35' : '1'; el.style.cursor = el.disabled ? 'not-allowed' : 'pointer'; });
  if (!page) {
    $('#canvasTitle').textContent = 'Nessuna tavola selezionata';
    $('#canvasMeta').textContent = '—';
    return;
  }
  const index = state.pages.indexOf(page);
  $('#canvasTitle').textContent = pageLabel(page,index);
  $('#canvasMeta').textContent = `PAGINA ${String(index + 1).padStart(2,'0')} / ${String(state.pages.length).padStart(2,'0')}  ·  ${page.width && page.height ? `${page.width} × ${page.height} PX` : `${page.panelCount} VIGNETTE`}`;
  if (page.imageData) {
    $('#canvasImage').src = page.imageData;
    $('#canvasImage').classList.remove('hidden');
  } else {
    $('#pagePlaceholder').classList.remove('hidden');
    const layouts = layoutPatterns[page.layout] || layoutPatterns.cinematic;
    $('#placeholderPanels').style.gridTemplateColumns = layouts.columns;
    $('#placeholderPanels').style.gridTemplateRows = layouts.rows;
    $('#placeholderPanels').innerHTML = layouts.cells.map((cell, i) => `<div class="placeholder-panel" style="grid-column:${cell[0]};grid-row:${cell[1]}">VIGNETTA ${i+1}</div>`).join('');
  }
}
function renderSequence() {
  const strip = $('#sequenceStrip');
  if (!state.pages.length) { strip.innerHTML = '<div class="strip-empty">Aggiungi le tavole per visualizzare qui la sequenza.</div>'; return; }
  strip.innerHTML = state.pages.map((page,index) => `<button class="strip-card ${page.id === state.selectedId ? 'active' : ''}" data-page-id="${page.id}"><span class="strip-preview">${page.imageData ? `<img src="${page.imageData}" alt="" />` : String(index+1).padStart(2,'0')}</span><small>${String(index+1).padStart(2,'0')} · ${escapeHTML(pageLabel(page,index))}</small></button>`).join('');
}

const layoutPatterns = {
  cinematic: { name:'Cinematografica', description:'Poche vignette e forte enfasi sulle inquadrature.', columns:'1fr 1fr', rows:'1fr 1fr 1fr', cells:[[1,1],[2,1],[1,2],[2,2],[1,3],[2,3]] },
  classic: { name:'Classica', description:'Griglia regolare, lettura chiara e ritmo stabile.', columns:'1fr 1fr', rows:'1fr 1fr', cells:[[1,1],[2,1],[1,2],[2,2]] },
  action: { name:'Azione', description:'Tagli asimmetrici e una vignetta dominante.', columns:'1fr 1fr', rows:'1fr 1fr 1fr', cells:[[1,1],[2,1],[1,2],[1,3],[2,2]], },
  splash: { name:'Splash page', description:'Una grande immagine d’impatto, ideale per una rivelazione.', columns:'1fr', rows:'1fr', cells:[[1,1]] }
};
function makeLayoutMini(layout) {
  const p = layoutPatterns[layout];
  const n = layout === 'splash' ? 1 : layout === 'classic' ? 4 : layout === 'action' ? 5 : 6;
  return `<span class="layout-mini"><span class="panel-visual" style="grid-template-columns:${p.columns};grid-template-rows:${p.rows}">${p.cells.slice(0,n).map(cell=>`<i class="mini-cell" style="grid-column:${cell[0]};grid-row:${cell[1]}"></i>`).join('')}</span></span>`;
}
function renderPageInspector(page) {
  const index = state.pages.indexOf(page);
  return `
    <div class="field"><label for="pageTitle">TITOLO / RIFERIMENTO</label><input id="pageTitle" data-field="title" value="${escapeHTML(page.title)}" placeholder="Es. L'inizio dello scontro" /></div>
    <div class="field"><label for="chapterName">CAPITOLO</label><input id="chapterName" data-field="chapter" value="${escapeHTML(page.chapter || '')}" placeholder="Capitolo 1" /></div>
    <div class="field"><label for="pageNotes">FUNZIONE NARRATIVA</label><textarea id="pageNotes" data-field="notes" placeholder="Cosa deve ottenere questa pagina? Es. introdurre il rivale e creare tensione.">${escapeHTML(page.notes)}</textarea><small>Annota l’obiettivo emotivo o narrativo della tavola.</small></div>
    <div class="divider"></div>
    <h3 class="inspector-section-title">Sceneggiatura e dialoghi</h3>
    <div class="field"><label for="pageScript">TESTO DELLA TAVOLA</label><textarea id="pageScript" class="script-field" data-field="script" placeholder="V1 — Campo medio: ...\nPERSONAGGIO: ...\nSFX: ...">${escapeHTML(page.script)}</textarea><small>Puoi usare V1, V2… per le vignette e il nome del personaggio prima della battuta.</small></div>
    <div class="divider"></div>
    <div class="field-row"><div class="field"><label for="panelCount">NUMERO VIGNETTE</label><select id="panelCount" data-field="panelCount">${[1,2,3,4,5,6,7,8,9].map(n=>`<option value="${n}" ${page.panelCount===n?'selected':''}>${n}</option>`).join('')}</select></div><div class="field"><label>POSIZIONE</label><div class="field-input-static">${String(index+1).padStart(2,'0')} / ${String(state.pages.length).padStart(2,'0')}</div></div></div>
    ${page.imageData ? `<button class="delete-image" id="removeImage">Rimuovi l’immagine mantenendo la scheda della tavola</button>` : `<div class="hint-card"><strong>Questa pagina è ancora una bozza</strong><p>Quando avrai generato l’illustrazione in ChatGPT, usa “Importa tavola” per inserirla qui.</p></div>`}
  `;
}

const promptBeatOptions = [
  ['intro','Introduzione / establishing'],['dialogue','Dialogo / confronto'],['action','Azione / impatto'],
  ['reaction','Reazione'],['reveal','Rivelazione'],['suspense','Suspense / attesa'],['transition','Transizione'],['emotion','Pausa emotiva']
];
const promptShotOptions = [
  ['Campo lunghissimo','Campo lunghissimo'],['Campo lungo','Campo lungo'],['Campo medio','Campo medio'],
  ['Mezzo busto','Mezzo busto'],['Primo piano','Primo piano'],['Primissimo piano','Primissimo piano'],
  ['Dettaglio','Dettaglio'],['Soggettiva (POV)','Soggettiva (POV)'],['Over the shoulder','Over the shoulder'],
  ['Plongée','Plongée'],['Contre-plongée','Contre-plongée'],['Dutch angle','Dutch angle']
];
const promptCompositionOptions = [
  ['Triangolare','Triangolare'],['Diagonale dinamica','Diagonale dinamica'],['Simmetrica','Simmetrica'],
  ['Sbilanciata / tensione','Sbilanciata / tensione'],['Campo largo con spazio negativo','Campo largo con spazio negativo'],
  ['Primo piano isolato','Primo piano isolato'],['Profondità a più piani','Profondità a più piani']
];
function renderPromptOptions(options, selected) {
  return options.map(option => "<option value='" + escapeHTML(option[0]) + "'" + (option[0] === selected ? " selected" : "") + ">" + escapeHTML(option[1]) + "</option>").join('');
}
function promptDirectionNote(page) {
  const beat = {
    intro:"Prima chiarisci dove siamo: ambiente, distanze e posizione dei personaggi devono essere leggibili.",
    dialogue:"Mantieni l'asse d'azione e la continuità degli sguardi; alterna le inquadrature senza invertire casualmente la posizione dei personaggi.",
    action:"Rendi leggibili anticipazione, traiettoria e impatto. La posa deve comunicare la direzione del movimento anche senza effetti.",
    reaction:"La reazione deve essere leggibile nel volto e nel gesto. Un primo piano o un dettaglio può dare peso alla pausa.",
    reveal:"Controlla cosa viene mostrato al lettore e in quale momento: prepara il dettaglio senza svelare tutto troppo presto.",
    suspense:"Usa fuori campo, ombre e spazio negativo per controllare l'attesa; non nascondere però l'informazione necessaria a capire la scena.",
    transition:"Crea un ponte visivo o spaziale con la tavola precedente e rendi chiaro il cambio di luogo o di tempo.",
    emotion:"Riduci gli elementi concorrenti e lascia respirare il momento; gesto, sguardo e composizione devono sostenere l'emozione."
  };
  const shots = {
    "Campo lunghissimo":"L'ambiente domina; il personaggio può apparire piccolo e isolato.",
    "Campo lungo":"Mostra corpo intero e rapporto con lo spazio, mantenendo leggibile l'azione.",
    "Campo medio":"Equilibra gesto, personaggio e ambiente; utile per azioni e dialoghi dinamici.",
    "Mezzo busto":"Concentra l'attenzione su postura, mani e interazione.",
    "Primo piano":"Privilegia emozione e sguardo; evita dettagli di sfondo che distraggono.",
    "Primissimo piano":"Usalo per un dettaglio emotivo o una rivelazione intensa.",
    "Dettaglio":"Inquadra un oggetto, una mano o un indizio; il dettaglio deve avere una funzione narrativa precisa.",
    "Soggettiva (POV)":"Mostra ciò che vede il personaggio e orienta chiaramente lo sguardo del lettore.",
    "Over the shoulder":"Mantieni riconoscibili spalla, posizione e direzione dello sguardo tra i personaggi.",
    "Plongée":"La visuale dall'alto può suggerire vulnerabilità, distanza o controllo dello spazio.",
    "Contre-plongée":"La visuale dal basso può dare imponenza o minaccia; evita distorsioni casuali.",
    "Dutch angle":"L'inclinazione deve sottolineare instabilità o tensione, non essere solo decorativa."
  };
  return (beat[page.promptBeat || 'action'] || beat.action) + " " + (shots[page.promptShot || 'Campo medio'] || "");
}
function buildPromptBrief(page) {
  const index = state.pages.indexOf(page);
  const previous = index > 0 ? state.pages[index-1] : null;
  const next = index >= 0 && index < state.pages.length-1 ? state.pages[index+1] : null;
  const summary = (item, number) => {
    if (!item) return "";
    const parts = ["Tavola " + String(number).padStart(2,'0') + ": " + (item.title || "Senza titolo")];
    if (item.notes) parts.push("funzione: " + item.notes);
    if (item.script) parts.push("azione/dialoghi: " + item.script.slice(0,420));
    return parts.join(" — ");
  };
  const references = (page.references || []).filter(reference => reference.imageData);
  const referenceBrief = references.length ? references.map((reference,refIndex) => {
    const role = referenceKindLabels[reference.kind] || "Altro riferimento";
    return "REF " + String(refIndex+1).padStart(2,'0') + " — " + role +
      String.fromCharCode(10) + "Nome / soggetto: " + (reference.label || reference.imageName || "Senza nome") +
      String.fromCharCode(10) + "File da allegare in ChatGPT: " + (reference.imageName || "immagine di riferimento") +
      String.fromCharCode(10) + "Indicazioni: " + (reference.notes || "Usa l'immagine secondo il suo ruolo e conserva gli elementi distintivi pertinenti.");
  }).join(String.fromCharCode(10,10)) : "Nessuna immagine di riferimento caricata per questa tavola.";
  return [
    "BRIEF DI REGIA PER COMIC-MAKER",
    "",
    "Agisci come assistente di regia, sceneggiatore visivo e consulente di grammatica del fumetto. Trasforma il mio appunto in un'immagine coerente con la sequenza, non limitarti a riscriverlo.",
    "",
    "PROGETTO: " + (state.title || "Topoloni K.O."),
    "CAPITOLO: " + (page.chapter || state.chapter || ""),
    "POSIZIONE: tavola " + (index+1) + " di " + state.pages.length,
    "TITOLO: " + (page.title || "Senza titolo"),
    "FUNZIONE NARRATIVA: " + (page.notes || "Da definire a partire dall'appunto"),
    "",
    "APPUNTO GREZZO",
    page.promptIdea || page.notes || "Aiutami a definire la scena a partire dalla sceneggiatura.",
    "",
    "SCENEGGIATURA E DIALOGHI",
    page.script || "Non specificati. Non inventare dialoghi o scritte nell'immagine.",
    "",
    "REGIA DESIDERATA",
    "Beat narrativo: " + (promptBeatOptions.find(o=>o[0]===(page.promptBeat||'action'))?.[1] || "Azione / impatto"),
    "Significato del beat: " + (promptBeatGuides[page.promptBeat||'action']?.description || ""),
    "Esempio del beat: " + (promptBeatGuides[page.promptBeat||'action']?.example || ""),
    "Inquadratura principale: " + (page.promptShot || "Campo medio"),
    "Significato dell'inquadratura: " + (promptShotGuides[page.promptShot||'Campo medio']?.description || ""),
    "Esempio di inquadratura: " + (promptShotGuides[page.promptShot||'Campo medio']?.example || ""),
    "Composizione: " + (page.promptComposition || "Diagonale dinamica"),
    "Significato della composizione: " + (promptCompositionGuides[page.promptComposition||'Diagonale dinamica']?.description || ""),
    "Esempio di composizione: " + (promptCompositionGuides[page.promptComposition||'Diagonale dinamica']?.example || ""),
    "Emozione/atmosfera: " + (page.promptEmotion || "Da dedurre dall'azione"),
    "Continuità visiva: " + (page.promptContinuity || "Mantieni coerenti personaggi, abiti, oggetti, orientamento e ambiente rispetto alle tavole vicine e alle immagini di riferimento che allegherò."),
    "Stile/riferimenti: " + (page.promptStyle || "Mantieni lo stile grafico e il character design già stabiliti nel progetto; usa le immagini di riferimento allegate come vincolo visivo."),
    "",
    "REFERENCE VISIVE DA ALLEGARE MANUALMENTE A CHATGPT",
    referenceBrief,
    "",
    "Usa ogni immagine secondo la sua categoria, il nome e le istruzioni: character design = identità, proporzioni, volto, abiti e colori; ambiente/location = architettura, disposizione dello spazio, atmosfera e luce; oggetto/prop = forma e dettagli; stile grafico = tecnica di resa soltanto. Non confondere una reference di ambiente con il design del personaggio e non copiare automaticamente le pose se non richiesto.",
    "IMPORTANTE: le immagini restano archiviate in Comic-Maker e non vengono trasferite automaticamente nella chat esterna. Prima di generare, allega manualmente in ChatGPT i file elencati sopra, possibilmente nello stesso ordine.",
    "",
    "GRAMMATICA E STRUTTURA",
    "Layout: " + (layoutPatterns[page.layout]?.name || page.layout || "Cinematografica"),
    "Numero di vignette previsto: " + page.panelCount,
    "Rispetta l'ordine di lettura occidentale da sinistra a destra e dall'alto verso il basso, gutter chiari e gerarchia visiva inequivocabile. Se ci sono più vignette, varia le inquadrature in funzione dell'azione.",
    "",
    "CONTROLLO GRAMMATICALE E LEGGIBILITÀ (SUGGERIMENTI AUTOMATICI)",
    ...getGrammarSuggestions(page).map(item => item.tag + " — " + item.title + ": " + item.body),
    "Considera questi rilievi come suggerimenti editoriali: mantieni le scelte espressive intenzionali e segnala eventuali falsi positivi.",
    "",
    "CONTINUITÀ NELLA SEQUENZA",
    summary(previous,index) || "Prima tavola: stabilisci chiaramente spazio e riferimenti visivi.",
    summary(next,index+2) || "La tavola successiva non è ancora definita.",
    "",
    "IL TUO COMPITO",
    "1. Valuta se inquadratura, composizione e numero di vignette funzionano per il beat narrativo; segnala eventuali contraddizioni e proponi correzioni concrete.",
    "2. Genera un prompt visivo finale, preciso e pronto per il generatore d'immagini, preferibilmente in inglese se migliora il risultato.",
    "3. Specifica disposizione delle vignette, piani, direzione dei movimenti, sguardi, luce e dettagli indispensabili alla lettura.",
    "4. Proteggi la continuità dei personaggi e degli oggetti: non cambiare design, abiti o proporzioni senza richiesta.",
    "5. Non inserire testo casuale, lettering illeggibile o balloon inventati. Rispetta le battute indicate e lascia spazio pulito per il lettering quando necessario.",
    "6. Restituisci anche una breve lista di elementi da evitare. Non generare un layout diverso da quello richiesto.",
    "7. Confronta le immagini di riferimento allegate con le relative etichette: mantieni ogni personaggio e ambiente riconoscibile e coerente, senza trasferire caratteristiche da una reference all'altra."
  ].join("\n");
}

const promptBeatGuides = {
  intro: { title:"Introduzione / establishing", description:"Serve a far capire al lettore dove siamo e chi si trova nella scena, prima che inizi l'azione.", example:"Una vignetta ampia mostra la palestra, il ring e i due avversari prima del combattimento." },
  dialogue: { title:"Dialogo / confronto", description:"La scena si concentra su due o più personaggi che parlano, si sfidano o si scambiano informazioni.", example:"Un personaggio a sinistra e uno a destra si guardano mentre discutono." },
  action: { title:"Azione / impatto", description:"La vignetta deve rendere chiaro un movimento, un colpo o una conseguenza fisica.", example:"Un pugno parte, attraversa lo spazio e arriva all'avversario: il lettore capisce subito la direzione." },
  reaction: { title:"Reazione", description:"Mostra come un personaggio reagisce a qualcosa che ha appena visto, sentito o subito.", example:"Dopo il colpo, vediamo gli occhi spalancati dell'avversario." },
  reveal: { title:"Rivelazione", description:"Fa scoprire un dettaglio o un personaggio al momento giusto, creando sorpresa o cambiando il significato della scena.", example:"Una porta si apre e nella vignetta successiva compare il vero antagonista." },
  suspense: { title:"Suspense / attesa", description:"Trattiene un'informazione e fa aspettare il lettore, senza rendere confusa la scena.", example:"Un'ombra si avvicina dietro una tenda, ma non vediamo ancora chi sia." },
  transition: { title:"Transizione", description:"Collega due momenti o luoghi diversi, così il passaggio di tempo o spazio è comprensibile.", example:"Una vignetta mostra il sole che tramonta e la successiva una strada di notte." },
  emotion: { title:"Pausa emotiva", description:"Rallenta l'azione e lascia spazio a un sentimento o a un pensiero importante.", example:"Dopo una sconfitta, il protagonista resta seduto in silenzio mentre la palestra si svuota." }
};
const promptShotGuides = {
  "Campo lunghissimo": { title:"Campo lunghissimo", description:"L'ambiente occupa quasi tutta l'immagine; i personaggi sono piccoli. Serve a mostrare un luogo enorme o l'isolamento.", example:"Il protagonista è un puntino in mezzo a uno stadio gigantesco." },
  "Campo lungo": { title:"Campo lungo", description:"Vediamo il personaggio a figura intera e anche lo spazio che lo circonda. Si capisce bene dove si trova e cosa sta facendo.", example:"Due combattenti sono visibili dalla testa ai piedi sul ring." },
  "Campo medio": { title:"Campo medio", description:"Il personaggio e la sua azione sono ben visibili, ma resta abbastanza ambiente per capire la situazione. È un buon equilibrio tra gesto e contesto.", example:"Vediamo il lottatore quasi a figura intera mentre carica un pugno e l'avversario davanti a lui." },
  "Mezzo busto": { title:"Mezzo busto", description:"L'inquadratura taglia circa all'altezza della vita o del busto. Fa leggere bene gesti, mani e dialoghi.", example:"Due personaggi parlano faccia a faccia, visibili dalla vita in su." },
  "Primo piano": { title:"Primo piano", description:"Il volto occupa gran parte della vignetta. Serve per dare importanza a uno sguardo o a un'espressione.", example:"Vediamo il viso del protagonista che capisce di essere stato tradito." },
  "Primissimo piano": { title:"Primissimo piano", description:"Mostra una parte molto ravvicinata del volto o del corpo. È più intenso del primo piano e va usato per un momento importante.", example:"Solo gli occhi del personaggio, spalancati per la paura." },
  "Dettaglio": { title:"Dettaglio", description:"Isola un oggetto o una piccola parte del corpo, così il lettore nota qualcosa di preciso.", example:"Una mano stringe una carta nascosta sotto il tavolo." },
  "Soggettiva (POV)": { title:"Soggettiva (POV)", description:"Vediamo la scena come se guardassimo attraverso gli occhi di un personaggio.", example:"Inquadriamo il rivale esattamente dal punto di vista del protagonista." },
  "Over the shoulder": { title:"Over the shoulder", description:"La scena è vista da dietro la spalla di un personaggio; la sua spalla resta in primo piano e l'altro è davanti.", example:"Da dietro Ferdi vediamo il suo avversario che gli parla." },
  "Plongée": { title:"Plongée (dall'alto)", description:"La scena è osservata dall'alto verso il basso. Può far sembrare un personaggio piccolo, esposto o in difficoltà.", example:"Vediamo dall'alto il protagonista a terra al centro del ring." },
  "Contre-plongée": { title:"Contre-plongée (dal basso)", description:"La scena è osservata dal basso verso l'alto. Può rendere un personaggio imponente o minaccioso.", example:"Dal livello del pavimento guardiamo il campione che incombe sopra di noi." },
  "Dutch angle": { title:"Dutch angle (inquadratura inclinata)", description:"L'immagine è ruotata e l'orizzonte è storto. Comunica instabilità, caos o disorientamento.", example:"Durante una caduta, il ring e le corde appaiono inclinati." }
};
const promptCompositionGuides = {
  "Triangolare": { title:"Composizione triangolare", description:"I tre elementi più importanti vengono disposti idealmente ai vertici di un triangolo. L'occhio passa dall'uno all'altro.", example:"Il volto del protagonista in alto, il rivale in basso a sinistra e la palla tra loro in basso a destra." },
  "Diagonale dinamica": { title:"Diagonale dinamica", description:"Corpi, sguardi o movimento seguono una linea obliqua, dando energia e direzione alla scena.", example:"Il pugno parte dal basso a sinistra e colpisce verso l'alto a destra." },
  "Simmetrica": { title:"Composizione simmetrica", description:"Gli elementi sono distribuiti in modo equilibrato ai due lati. Trasmette ordine, sfida o solennità.", example:"Due avversari si fronteggiano, uno a sinistra e uno a destra, come in uno specchio." },
  "Sbilanciata / tensione": { title:"Composizione sbilanciata", description:"Il soggetto è spostato verso un lato e lascia uno spazio vuoto o una massa visiva dall'altra parte. Crea attesa o disagio.", example:"Il protagonista è schiacciato sul bordo sinistro e guarda il grande spazio vuoto a destra." },
  "Campo largo con spazio negativo": { title:"Spazio negativo", description:"Si lascia molto spazio libero attorno al soggetto. Il vuoto diventa parte del racconto e lo fa sembrare solo o vulnerabile.", example:"Un personaggio è piccolo in un corridoio quasi completamente vuoto." },
  "Primo piano isolato": { title:"Primo piano isolato", description:"Un volto o un oggetto viene separato visivamente dal resto, senza elementi che rubino l'attenzione.", example:"Il viso del personaggio è al centro, con sfondo semplice e pochi dettagli." },
  "Profondità a più piani": { title:"Profondità a più piani", description:"La scena usa elementi vicini, intermedi e lontani per creare profondità e far capire le distanze.", example:"Una mano enorme in primo piano, i due lottatori al centro e il pubblico sullo sfondo." }
};
const layoutExamples = {
  cinematic:"Esempio: alterna una vignetta ampia per mostrare il luogo e vignette più strette per avvicinarti ai personaggi.",
  classic:"Esempio: quattro vignette regolari, comode per una conversazione o una sequenza spiegata con chiarezza.",
  action:"Esempio: una vignetta grande contiene il colpo decisivo, mentre quelle piccole preparano il movimento e mostrano la reazione.",
  splash:"Esempio: tutta la pagina è una sola immagine, per l'ingresso di un personaggio o una rivelazione spettacolare."
};
const referenceKindOptions = [['character','Character design / personaggio'],['environment','Ambiente / location'],['object','Oggetto / prop'],['style','Stile grafico / tecnica'],['other','Altro riferimento']];
const referenceKindLabels = Object.fromEntries(referenceKindOptions);
function renderReferenceCards(page) {
 const refs=Array.isArray(page.references)?page.references:[];
 if(!refs.length)return "<div class='reference-empty'>Non hai ancora aggiunto immagini. Puoi caricare un character sheet, un ambiente, un oggetto o un dettaglio da mantenere coerente.</div>";
 return "<div class='reference-list'>"+refs.map((reference,index)=>{
  const refId=escapeHTML(reference.id||String(index));
  const label=reference.label||reference.imageName||("Reference "+(index+1));
  return "<article class='reference-card'><div class='reference-preview'><img src='"+reference.imageData+"' alt='"+escapeHTML(label)+"' loading='lazy' /><span>REF "+String(index+1).padStart(2,'0')+"</span></div>"+
   "<div class='reference-fields'><div class='field'><label>TIPO DI REFERENCE</label><select data-reference-field='kind' data-reference-id='"+refId+"'>"+renderPromptOptions(referenceKindOptions,reference.kind||'character')+"</select></div>"+
   "<div class='field'><label>NOME / A CHI O A COSA SI RIFERISCE</label><input type='text' maxlength='100' data-reference-field='label' data-reference-id='"+refId+"' value='"+escapeHTML(label)+"' placeholder='Es. Ferdi — character sheet frontale' /></div>"+
   "<div class='field'><label>ISTRUZIONI PER QUESTA REFERENCE</label><textarea rows='2' maxlength='500' data-reference-field='notes' data-reference-id='"+refId+"' placeholder='Es. Mantieni volto, proporzioni, felpa e colori. Non copiare la posa.'>"+escapeHTML(reference.notes||"")+"</textarea></div>"+
   "<div class='reference-file-name'>"+escapeHTML(reference.imageName||'Immagine di riferimento')+(reference.width&&reference.height?" · "+reference.width+" × "+reference.height+" px":"")+"</div>"+
   "<button type='button' class='reference-remove' data-action='remove-reference' data-reference-id='"+refId+"'>Rimuovi questa reference</button></div></article>";
 }).join("")+"</div>";
}
function referenceFileExtension(reference) {
 const mime=String(reference.imageType||'').toLowerCase();
 const byMime={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'};
 if(byMime[mime])return byMime[mime];
 const ext=String(reference.imageName||'').split('.').pop().toLowerCase();
 return ext?ext.replace('jpeg','jpg').replace(/[^a-z0-9]/gi,''):'png';
}
function referenceArchivePath(pageIndex,refIndex,reference) {
 return "references/tavola-"+String(pageIndex+1).padStart(3,'0')+"/ref-"+String(refIndex+1).padStart(2,'0')+"-"+safeFileName(reference.label||reference.imageName||'reference')+"."+referenceFileExtension(reference);
}
function renderTechExplainer(kind, value) {
  const sources = { beat:promptBeatGuides, shot:promptShotGuides, composition:promptCompositionGuides };
  const guide = (sources[kind] || {})[value] || Object.values(sources[kind] || {})[0];
  if (!guide) return "";
  return "<div class='tech-explainer'><strong>" + escapeHTML(guide.title) + "</strong><p>" + escapeHTML(guide.description) + "</p><p class='tech-example'><b>Esempio:</b> " + escapeHTML(guide.example) + "</p></div>";
}
function renderLayoutChoices(page) {
  return "<div class='layout-choice-grid'>" + Object.entries(layoutPatterns).map(([key,layout]) =>
    "<button class='layout-card " + (page.layout===key ? "selected" : "") + "' data-layout='" + key + "'>" +
    makeLayoutMini(key) + "<span class='layout-copy'><strong>" + escapeHTML(layout.name) + "</strong><small>" + escapeHTML(layout.description) + "</small><small class='layout-example'>" + escapeHTML(layoutExamples[key]) + "</small></span></button>"
  ).join("") + "</div>";
}
function renderGrammarFeedback(page) {
  return getGrammarSuggestions(page).map(item =>
    "<div class='suggestion " + escapeHTML(item.kind) + "'><span class='suggestion-tag'>" + escapeHTML(item.tag) + "</span><strong>" + escapeHTML(item.title) + "</strong><p>" + escapeHTML(item.body) + "</p></div>"
  ).join("");
}
function renderFullPageStudio(page) {
  const index = state.pages.indexOf(page);
  const position = String(index+1).padStart(2,'0') + " / " + String(state.pages.length).padStart(2,'0');
  const references = (page.references || []).filter(reference => reference.imageData);
  const compositionOpen = (page.layout && page.layout !== "cinematic") || page.panelCount !== 3 ||
    page.promptEmotion || page.promptContinuity || page.promptStyle ||
    (page.promptBeat && page.promptBeat !== "action") ||
    (page.promptShot && page.promptShot !== "Campo medio") ||
    (page.promptComposition && page.promptComposition !== "Diagonale dinamica") ? " open" : "";
  const scriptOpen = page.script || page.promptIdea || page.notes || page.title ? " open" : "";
  const reviewOpen = page.promptBrief ? " open" : "";
  const output = page.promptBrief
    ? "<div class='field'><label for='promptBriefOutput'>BRIEFING PRONTO</label><textarea id='promptBriefOutput' class='prompt-brief-output' readonly>" + escapeHTML(page.promptBrief) + "</textarea><small>Il testo è già stato copiato. Puoi copiarlo di nuovo da qui se serve.</small></div>"
    : "<div class='prompt-empty'>Dopo la preparazione, il briefing completo sarà disponibile qui anche se ChatGPT non si apre automaticamente.</div>";
  return "<div class='studio-compact-head'><div><span class='section-kicker'>FLUSSO DI CREAZIONE</span><h3>Costruiamo la tavola</h3></div><span class='studio-position'>" + position + "</span></div>" +
    "<p class='studio-flow-intro'>Segui quest’ordine: prima definisci l’aspetto visivo, poi la disposizione delle vignette e infine racconta la scena e scrivi i dialoghi.</p>" +
    "<div class='studio-quick-folds'>" +
    "<details class='studio-fold studio-fold-reference' data-studio-fold='references' open><summary><span>1 · Reference visive</span><small>Personaggi, ambienti, oggetti e stile</small></summary><div class='studio-fold-body'>" +
    "<p class='studio-step-help'>Partiamo dalle immagini che devono guidare la tavola. Carica character design, luoghi, oggetti o esempi dello stile da mantenere.</p>" +
    renderReferenceCards(page) +
    "<input id='referenceUpload' type='file' accept='image/*' multiple hidden /><div class='reference-upload-row'><button type='button' class='button button-outline' data-action='add-reference'>＋ Aggiungi immagini di riferimento</button><span>Massimo 8 immagini · 12 MB ciascuna</span></div>" +
    "<p class='compact-note'>Le reference restano collegate alla tavola e vengono descritte nel briefing. In ChatGPT dovrai allegarle manualmente.</p>" +
    "</div></details>" +
    "<details class='studio-fold' data-studio-fold='composition'" + compositionOpen + "><summary><span>2 · Composizione della pagina</span><small>Vignette, layout, inquadrature e atmosfera</small></summary><div class='studio-fold-body'>" +
    "<p class='studio-step-help'>Decidi come distribuire le vignette e come guidare lo sguardo del lettore. Puoi lasciare le scelte tecniche sui valori predefiniti.</p>" +
    "<div class='field'><label for='panelCount'>NUMERO DI VIGNETTE</label><select id='panelCount' data-field='panelCount'>" + [1,2,3,4,5,6,7,8,9].map(n=>"<option value='"+n+"' "+(page.panelCount===n?"selected":"")+">"+n+"</option>").join("") + "</select></div>" +
    "<div class='compact-subhead'>STRUTTURA DELLA PAGINA</div>" + renderLayoutChoices(page) +
    "<div class='compact-subhead'>REGIA E LINGUAGGIO VISIVO</div><div class='compact-select-grid'>" +
    "<div class='field'><label for='promptBeat'>TIPO DI MOMENTO</label><select id='promptBeat' data-field='promptBeat'>" + renderPromptOptions(promptBeatOptions,page.promptBeat||'action') + "</select>" + renderTechExplainer('beat',page.promptBeat||'action') + "</div>" +
    "<div class='field'><label for='promptShot'>INQUADRATURA</label><select id='promptShot' data-field='promptShot'>" + renderPromptOptions(promptShotOptions,page.promptShot||'Campo medio') + "</select>" + renderTechExplainer('shot',page.promptShot||'Campo medio') + "</div>" +
    "<div class='field'><label for='promptComposition'>COMPOSIZIONE</label><select id='promptComposition' data-field='promptComposition'>" + renderPromptOptions(promptCompositionOptions,page.promptComposition||'Diagonale dinamica') + "</select>" + renderTechExplainer('composition',page.promptComposition||'Diagonale dinamica') + "</div></div>" +
    "<div class='field'><label for='promptEmotion'>EMOZIONE / ATMOSFERA</label><input id='promptEmotion' data-field='promptEmotion' value='" + escapeHTML(page.promptEmotion||"") + "' placeholder='Es. tensione, sorpresa, comicità assurda' /></div>" +
    "<div class='field'><label for='promptContinuity'>CONTINUITÀ DA MANTENERE</label><textarea id='promptContinuity' rows='2' data-field='promptContinuity' placeholder='Aspetto dei personaggi, abiti, oggetti, luogo, direzione del movimento...'>" + escapeHTML(page.promptContinuity||"") + "</textarea></div>" +
    "<div class='field'><label for='promptStyle'>STILE VISIVO GENERALE</label><textarea id='promptStyle' rows='2' data-field='promptStyle' placeholder='Regole grafiche o stile del fumetto da rispettare.'>" + escapeHTML(page.promptStyle||"") + "</textarea></div>" +
    "<div class='prompt-direction' id='directionFeedback'><span class='suggestion-tag'>AIUTO DI REGIA</span><p>" + escapeHTML(promptDirectionNote(page)) + "</p><small>" + escapeHTML(layoutPatterns[page.layout]?.name||page.layout) + " · " + page.panelCount + " vignette</small></div>" +
    "</div></details>" +
    "<details class='studio-fold' data-studio-fold='script'" + scriptOpen + "><summary><span>3 · Scena e sceneggiatura</span><small>Cosa succede nella pagina e cosa dicono i personaggi</small></summary><div class='studio-fold-body'>" +
    "<p class='studio-step-help'>Ora racconta liberamente cosa accade nella pagina. Poi scrivi le azioni vignetta per vignetta, i dialoghi, i suoni e le didascalie.</p>" +
    "<div class='field-row'><div class='field'><label for='pageTitle'>TITOLO DELLA TAVOLA</label><input id='pageTitle' data-field='title' value='" + escapeHTML(page.title||"") + "' placeholder='Es. L’inizio dello scontro' /></div>" +
    "<div class='field'><label for='chapterName'>CAPITOLO</label><input id='chapterName' data-field='chapter' value='" + escapeHTML(page.chapter||"") + "' placeholder='Capitolo 1' /></div></div>" +
    "<div class='field'><label for='pageNotes'>OBIETTIVO NARRATIVO (FACOLTATIVO)</label><textarea id='pageNotes' rows='2' data-field='notes' placeholder='Es. introdurre il rivale e creare tensione.'>" + escapeHTML(page.notes||"") + "</textarea></div>" +
    "<div class='field'><label for='promptIdea'>COSA SUCCEDE NELLA PAGINA?</label><textarea id='promptIdea' class='prompt-idea' data-field='promptIdea' placeholder='Spiega la scena con parole tue: dove siamo, chi è presente, cosa accade, come si muovono i personaggi e quale momento vuoi raccontare...'>" + escapeHTML(page.promptIdea||"") + "</textarea><small>Non serve usare termini tecnici: descrivi semplicemente ciò che immagini.</small></div>" +
    "<div class='field'><label for='pageScript'>SCENEGGIATURA, AZIONI E DIALOGHI</label><textarea id='pageScript' class='script-field' data-field='script' placeholder='V1 — I due avversari si fronteggiano.\\nFERDI: Questa volta non scappo!\\nV2 — Il rivale sorride e prepara il colpo.\\nRIVALE: Sei proprio sicuro?\\nSFX: BOOM!'>" + escapeHTML(page.script||"") + "</textarea><small>Usa V1, V2… per le vignette; PERSONAGGIO: per le battute, SFX: per i suoni e DIDASCALIA: per le didascalie.</small></div>" +
    (page.imageData ? "<button class='delete-image' id='removeImage'>Rimuovi l’immagine mantenendo la scheda della tavola</button>" : "<div class='compact-note'>Dopo aver generato l’immagine in ChatGPT, importala in questa stessa tavola.</div>") +
    "<div class='quick-prepare'><button class='button button-primary button-full' data-action='prepare-page'>✦ Prepara la tavola in ChatGPT</button><span>Il briefing unirà reference, composizione, descrizione della scena, azioni e dialoghi.</span></div>" +
    "</div></details>" +
    "<details class='studio-fold' data-studio-fold='review'" + reviewOpen + "><summary><span>Controllo e briefing</span><small>Grammatica, leggibilità e testo pronto per ChatGPT</small></summary><div class='studio-fold-body'>" +
    "<div class='inspector-note compact-note'>Controllo automatico di supporto: individua alcune criticità comuni, ma non sostituisce una revisione editoriale.</div><div id='grammarFeedback'>" + renderGrammarFeedback(page) + "</div>" +
    "<div class='pill-row'><span class='pill'>Una voce per balloon</span><span class='pill'>Code chiare</span><span class='pill'>Testo leggibile</span><span class='pill'>SFX coerenti</span></div>" +
    "<div class='prompt-output'>" + output + "</div>" +
    (page.promptBrief ? "<div class='prompt-actions'><button class='button button-outline button-full' data-action='copy-prompt'>Copia di nuovo il briefing</button></div>" : "") +
    "<p class='compact-note'>Dopo la generazione, scarica l’immagine e importala in questa stessa tavola per conservarne l’ordine nella sequenza.</p>" +
    "</div></details></div>";
}
function refreshInlineGuidance(page, field) {
  if (field === 'promptBeat' && $('#promptBeat')) $('#promptBeat').parentElement.querySelector('.tech-explainer').outerHTML = renderTechExplainer('beat',page.promptBeat||'action');
  if (field === 'promptShot' && $('#promptShot')) $('#promptShot').parentElement.querySelector('.tech-explainer').outerHTML = renderTechExplainer('shot',page.promptShot||'Campo medio');
  if (field === 'promptComposition' && $('#promptComposition')) $('#promptComposition').parentElement.querySelector('.tech-explainer').outerHTML = renderTechExplainer('composition',page.promptComposition||'Diagonale dinamica');
  const direction = $('#directionFeedback');
  if (direction) direction.innerHTML = "<span class='suggestion-tag'>AIUTO DI REGIA</span><p>" + escapeHTML(promptDirectionNote(page)) + "</p><small>Tavola " + (state.pages.indexOf(page)+1) + " di " + state.pages.length + " · " + escapeHTML(layoutPatterns[page.layout]?.name||page.layout) + " · " + page.panelCount + " vignette</small>";
  const grammar = $('#grammarFeedback');
  if (grammar && field === 'script') grammar.innerHTML = renderGrammarFeedback(page);
}

function copyTextToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  return Promise.reject(new Error("Copia negli appunti non disponibile in questo browser"));
}
function copyCurrentPromptBrief() {
  const page=selectedPage();
  if(!page)return;
  const brief=page.promptBrief||buildPromptBrief(page);
  if(!page.promptBrief)updatePage(page.id,{promptBrief:brief});
  copyTextToClipboard(brief).then(()=>showToast("Briefing copiato: incollalo nella chat di ChatGPT"))
    .catch(()=>showToast("Copia manualmente il testo dal riquadro del briefing"));
}
function openPromptInChatGPT() {
  const page=selectedPage();
  if(!page){showToast("Crea o seleziona prima una tavola");return;}
  const brief=page.promptBrief||buildPromptBrief(page);
  state.activeTab='page';
  if(!page.promptBrief){
    const i=state.pages.findIndex(item=>item.id===page.id);
    state.pages[i]={...page,promptBrief:brief};
    scheduleSave();
  }
  renderInspector();
  const reviewFold = inspectorEl.querySelector("details[data-studio-fold='review']");
  if (reviewFold) reviewFold.open = true;
  const chatWindow=window.open("https://chatgpt.com/","_blank","noopener,noreferrer");
  const referenceCount = (page.references || []).filter(reference => reference.imageData).length;
  const copiedMessage = referenceCount
    ? "Briefing copiato. In ChatGPT allega anche le " + referenceCount + " immagini di riferimento caricate qui."
    : "Briefing copiato: incollalo nella nuova chat di ChatGPT";
  copyTextToClipboard(brief).then(()=>showToast(chatWindow ? copiedMessage : "Apri ChatGPT e incolla il briefing. " + (referenceCount ? "Allega anche le reference." : "")))
    .catch(()=>showToast("ChatGPT aperto: copia il briefing dal riquadro"));
}

function getGrammarSuggestions(page) {
  const text = page.script || '';
  if (!text.trim()) return [{kind:'tip',tag:'PRIMO PASSO',title:'Scrivi la sceneggiatura',body:'Inserisci descrizioni, battute e suoni. L’analisi locale potrà controllare leggibilità, punteggiatura e densità dei balloon.'}];
  const findings = [];
  const dialogueLines = text.split('\n').filter(line => /:/.test(line) && line.trim().length > 0);
  const words = text.trim().split(/\s+/).length;
  const chars = text.length;
  const balloonTexts = dialogueLines.map(line => line.slice(line.indexOf(':')+1).trim()).filter(Boolean);
  if (/[!?]{3,}/.test(text)) findings.push({kind:'warning',tag:'PUNTEGGIATURA',title:'Attenzione a !!! o ???',body:'Più di due segni consecutivi possono appesantire il balloon. Valuta se l’intensità si capisce già dal disegno o dalla battuta.'});
  if (/(\b\w+\b)(?:\s+\1){2,}/i.test(text)) findings.push({kind:'warning',tag:'RIPETIZIONI',title:'Possibile ripetizione ravvicinata',body:'Controlla se una parola viene ripetuta involontariamente. La ripetizione può essere una scelta espressiva, ma deve sembrare intenzionale.'});
  if (balloonTexts.some(line => line.length > 120)) findings.push({kind:'warning',tag:'BALLOON',title:'Battuta probabilmente troppo lunga',body:'Una battuta supera 120 caratteri: valuta di dividerla in due balloon, sintetizzarla o distribuire l’informazione su più vignette.'});
  if (dialogueLines.length > 0 && balloonTexts.length && Math.max(...balloonTexts.map(x=>x.length)) > 80) findings.push({kind:'tip',tag:'LEGGIBILITÀ',title:'Controlla la densità del testo',body:'I balloon lunghi rallentano la lettura e occupano spazio visivo. Prova a mantenere una battuta per idea.'});
  if (words > 100 && page.panelCount <= 3) findings.push({kind:'warning',tag:'RITMO',title:'Molto testo per poche vignette',body:'La pagina contiene oltre 100 parole ma ha poche vignette. Potrebbe diventare una pagina molto verbosa: valuta una pausa visiva o una tavola aggiuntiva.'});
  if (dialogueLines.length === 0) findings.push({kind:'tip',tag:'FORMATO',title:'Distingui i livelli di testo',body:'Puoi indicare le battute come PERSONAGGIO: testo, gli effetti sonori come SFX: BOOM! e le didascalie come DIDASCALIA: testo.'});
  if (!/[.!?…]["»)]?$/.test(text.trim())) findings.push({kind:'tip',tag:'PUNTEGGIATURA',title:'Rileggi la chiusura delle battute',body:'Verifica che ogni frase abbia una chiusura coerente. Il punto finale può essere omesso in alcune convenzioni grafiche, purché lo stile resti uniforme.'});
  if (findings.length === 0) findings.push({kind:'good',tag:'CONTROLLO LOCALE',title:'Nessuna criticità evidente',body:'Il controllo automatico non rileva problemi comuni. Non sostituisce una revisione editoriale: rileggi ad alta voce per verificare naturalezza e ritmo.'});
  findings.unshift({kind:'tip',tag:'VOLUME TESTO',title:`${words} parole · ${chars} caratteri`,body:`${dialogueLines.length} righe con etichetta e ${page.panelCount} vignette impostate. Come punto di partenza, cerca di mantenere il testo funzionale all’azione e lasciare al disegno ciò che può raccontare.`});
  return findings;
}
function renderGrammar(page) {
  const findings = getGrammarSuggestions(page);
  return `<div class="section-kicker">REVISIONE DELLA TAVOLA</div><h3 class="inspector-section-title" style="margin-top:6px">Controllo dei dialoghi</h3><p class="inspector-note">Analisi euristica eseguita nel browser: individua alcuni problemi frequenti, ma non è un correttore grammaticale completo.</p><div class="divider"></div>${findings.map(item=>`<div class="suggestion ${item.kind}"><span class="suggestion-tag">${item.tag}</span><strong>${item.title}</strong><p>${item.body}</p></div>`).join('')}<div class="divider"></div><h3 class="inspector-section-title">Mini checklist editoriale</h3><div class="pill-row"><span class="pill">Una voce per balloon</span><span class="pill">Code di balloon chiare</span><span class="pill">Testo leggibile</span><span class="pill">SFX coerenti</span></div>`;
}
function renderLayout(page) {
  const tips = {
    cinematic: ['Alterna campi larghi e dettagli per guidare l’occhio.','Usa una vignetta più ampia per il momento emotivo o la rivelazione.','Lascia spazio negativo: non riempire ogni area con testo.'],
    classic: ['Mantieni una griglia regolare per le scene dialogate.','Usa la dimensione delle vignette per variare il ritmo senza confondere la lettura.','Mantieni margini e gutter costanti.'],
    action: ['Prepara la direzione del movimento prima di rompere la griglia.','Una vignetta dominante può rendere leggibile il colpo decisivo.','Controlla che l’ordine di lettura resti inequivocabile.'],
    splash: ['Una splash page funziona quando l’immagine comunica un evento importante.','Riduci balloon e didascalie: lascia parlare la composizione.','La pagina successiva dovrebbe raccogliere la conseguenza di questa immagine.']
  };
  return `<div class="section-kicker">COMPOSIZIONE E RITMO</div><h3 class="inspector-section-title" style="margin-top:6px">Scegli una struttura</h3><p class="inspector-note">La struttura guida la bozza. Puoi cambiare schema in qualsiasi momento.</p><div class="divider"></div>${Object.entries(layoutPatterns).map(([key,layout])=>`<button class="layout-card ${page.layout===key?'selected':''}" data-layout="${key}">${makeLayoutMini(key)}<span class="layout-copy"><strong>${layout.name}</strong><small>${layout.description}</small></span></button>`).join('')}<div class="divider"></div><h3 class="inspector-section-title">Suggerimenti per questa struttura</h3>${tips[page.layout].map((tip,i)=>`<div class="suggestion"><span class="suggestion-tag">${String(i+1).padStart(2,'0')} / REGIA</span><p>${tip}</p></div>`).join('')}<div class="hint-card"><strong>Regola d’oro</strong><p>Prima di aggiungere effetti e dettagli, verifica che sia chiaro dove guardare per primo, secondo e terzo.</p></div>`;
}
function renderInspector() {
  const page = selectedPage();
  if (!page) {
    inspectorFoldPageId = null;
    inspectorEl.innerHTML = `<div class="empty-inspector"><div class="section-kicker">PANNELLO EDITORIALE</div><h3 class="inspector-section-title" style="margin-top:8px">Il tuo assistente di regia</h3><p class="inspector-note">Seleziona una tavola per gestire reference visive, composizione, sceneggiatura, regia e controlli grammaticali.</p><div class="divider"></div><div class="hint-card"><strong>Come iniziare</strong><p>1. Crea una pagina vuota o importa una tavola.<br><br>2. Aggiungi prima le reference visive.<br><br>3. Definisci la composizione e infine scrivi scena e dialoghi.<br><br>4. Prepara il briefing e genera l’immagine.</p></div></div>`;
    return;
  }
  const samePage = inspectorFoldPageId === page.id;
  const previousFolds = samePage
    ? [...inspectorEl.querySelectorAll('details[data-studio-fold]')].map(fold => [fold.dataset.studioFold, fold.open])
    : [];
  inspectorEl.innerHTML = renderFullPageStudio(page);
  previousFolds.forEach(([key, open]) => {
    const fold = inspectorEl.querySelector("details[data-studio-fold='" + key + "']");
    if (fold) fold.open = open;
  });
  inspectorFoldPageId = page.id;
}
function render() {
  renderPageList();
  renderCanvas();
  renderSequence();
  renderInspector();
}

function crc32(bytes) {
  let crc = -1;
  for (let i=0; i<bytes.length; i++) {
    crc ^= bytes[i];
    for (let j=0; j<8; j++) crc = (crc >>> 1) ^ (-(crc & 1) & 0xEDB88320);
  }
  return (crc ^ -1) >>> 0;
}
function u16(value) { const a = new Uint8Array(2); new DataView(a.buffer).setUint16(0,value,true); return a; }
function u32(value) { const a = new Uint8Array(4); new DataView(a.buffer).setUint32(0,value>>>0,true); return a; }
function concatBytes(parts) { const size=parts.reduce((sum,p)=>sum+p.length,0); const out=new Uint8Array(size); let offset=0; for(const part of parts){out.set(part,offset);offset+=part.length;} return out; }
function dataUrlToBytes(dataUrl) {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i);
  return bytes;
}
function createZip(entries) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const data = entry.data instanceof Uint8Array ? entry.data : encoder.encode(entry.data);
    const crc = crc32(data);
    const local = concatBytes([u32(0x04034b50),u16(20),u16(0x0800),u16(0),u16(0),u16(0),u32(crc),u32(data.length),u32(data.length),u16(name.length),u16(0),name,data]);
    localParts.push(local);
    const central = concatBytes([u32(0x02014b50),u16(20),u16(20),u16(0x0800),u16(0),u16(0),u16(0),u32(crc),u32(data.length),u32(data.length),u16(name.length),u16(0),u16(0),u16(0),u16(0),u32(0),u32(offset),name]);
    centralParts.push(central);
    offset += local.length;
  }
  const centralDirectory = concatBytes(centralParts);
  const end = concatBytes([u32(0x06054b50),u16(0),u16(0),u16(entries.length),u16(entries.length),u32(centralDirectory.length),u32(offset),u16(0)]);
  return new Blob([...localParts,centralDirectory,end],{type:'application/zip'});
}
function safeFileName(name) { return (name || 'tavola').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9._-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,70) || 'tavola'; }
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href=url; a.download=filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function makeScriptDocument() {
  const lines = [`# ${state.title}`, `## ${state.chapter}`, '', `Numero tavole: ${state.pages.length}`, ''];
  state.pages.forEach((page,index)=>{
    lines.push(`## Tavola ${String(index+1).padStart(2,'0')} — ${page.title || 'Senza titolo'}`);
    lines.push(`Capitolo: ${page.chapter || ''}`);
    lines.push(`Impostazione: ${layoutPatterns[page.layout]?.name || page.layout} · ${page.panelCount} vignette`);
    if(page.notes) lines.push('', `Funzione narrativa: ${page.notes}`);
    if(page.script) lines.push('', '### Sceneggiatura', page.script);
    if(page.promptIdea) lines.push('', '### Appunto per la generazione dell’immagine', page.promptIdea);
    if((page.references || []).length) {
      lines.push('', '### Reference visive');
      (page.references || []).forEach((reference,refIndex) => {
        lines.push('- REF ' + (refIndex+1) + ': ' + (referenceKindLabels[reference.kind] || 'Altro riferimento') + ' — ' + (reference.label || reference.imageName || 'Senza nome'));
        if(reference.notes) lines.push('  - Indicazioni: ' + reference.notes);
        lines.push('  - File: ' + (reference.imageName || 'immagine di riferimento'));
      });
    }
    if(page.promptBrief) lines.push('', '### Briefing di regia per ChatGPT', page.promptBrief);
    if(page.imageName) lines.push('', `Immagine originale: ${page.imageName}`);
    lines.push('');
  });
  return lines.join('\n');
}
function buildExportZip() {
  if (!state.pages.length) throw new Error('Aggiungi almeno una tavola prima di esportare.');
  const entries = [];
  const manifest = {project:state.title, exportedAt:new Date().toISOString(), readingOrder:state.pages.map((page,index)=>({number:index+1,title:page.title||`Tavola ${index+1}`,chapter:page.chapter||'',image:page.imageData?`tavole/${String(index+1).padStart(3,'0')}-${safeFileName(page.imageName||page.title||'tavola')}`:null,layout:page.layout,panelCount:page.panelCount,notes:page.notes,script:page.script,promptIdea:page.promptIdea||'',promptBeat:page.promptBeat||'',promptShot:page.promptShot||'',promptComposition:page.promptComposition||'',promptEmotion:page.promptEmotion||'',promptContinuity:page.promptContinuity||'',promptStyle:page.promptStyle||'',promptBrief:page.promptBrief||'',references:(page.references||[]).map((reference,refIndex)=>({kind:reference.kind||'other',label:reference.label||reference.imageName||'',notes:reference.notes||'',file:reference.imageData?referenceArchivePath(index,refIndex,reference):null}))}))};
  state.pages.forEach((page,index)=>{
    if(page.imageData) {
      const mimeExt = ({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'})[String(page.imageType || '').toLowerCase()];
      const fileExt = String(page.imageName || '').split('.').pop().toLowerCase();
      const ext = mimeExt || (fileExt ? fileExt.replace('jpeg','jpg').replace(/[^a-z0-9]/gi,'') : 'png');
      const path = "tavole/" + String(index+1).padStart(3,'0') + "-" + safeFileName(page.imageName||page.title||'tavola') + "." + ext;
      entries.push({name:path,data:dataUrlToBytes(page.imageData)});
    }
    (page.references || []).forEach((reference,refIndex)=>{
      if(reference.imageData) entries.push({name:referenceArchivePath(index,refIndex,reference),data:dataUrlToBytes(reference.imageData)});
    });
  });
  entries.push({name:'sequenza.json',data:JSON.stringify(manifest,null,2)});
  entries.push({name:'sceneggiatura.md',data:makeScriptDocument()});
  entries.push({name:'LEGGIMI.txt',data:'Comic-Maker — archivio Topoloni K.O.\n\nLe immagini nella cartella tavole/ sono ordinate secondo la sequenza di lettura.\nLe reference visive sono nella cartella references/, organizzate per tavola.\nsequenza.json contiene metadati, ordine delle pagine e collegamenti alle reference.\nsceneggiatura.md contiene note narrative, dialoghi e descrizioni delle reference.\n\nLe pagine senza immagine sono presenti nei metadati e nella sceneggiatura.'});
  const blob = createZip(entries);
  return { blob, filename: `${safeFileName(state.title)}-tavole.zip` };
}
function exportZip() {
  try {
    const archive = buildExportZip();
    downloadBlob(archive.blob, archive.filename);
    showToast('Archivio ZIP creato');
  } catch (error) { showToast(error.message || 'Impossibile creare lo ZIP'); }
}

function supportedPageCount() {
  return state.pages.filter(page => {
    if (!page.imageData) return false;
    return Boolean({'image/jpeg':1,'image/png':1,'image/webp':1,'image/gif':1}[String(page.imageType || '').toLowerCase()] || /\.(jpe?g|png|webp|gif)$/i.test(page.imageName || ''));
  }).length;
}
function openPublishDialog() {
  const illustrated = state.pages.filter(page => page.imageData).length;
  const publishable = supportedPageCount();
  const drafts = state.pages.length - illustrated;
  $('#publishTitle').value = state.chapter?.trim() || 'Topoloni K.O.';
  $('#publishDescription').value = '';
  $('#publishToken').value = '';
  $('#publishConfirm').textContent = 'Crea ZIP e pubblica ↗';
  $('#publishStatus').textContent = '';
  $('#publishProgress').classList.add('hidden');
  $('#publishProgressBar').style.width = '0%';
  $('#publishResult').classList.add('hidden');
  $('#publishSummary').innerHTML = `<strong>${publishable} tavole pronte</strong> per la pubblicazione · ${drafts} bozze senza immagine non saranno inviate${illustrated > publishable ? ` · ${illustrated-publishable} immagini in formato non supportato saranno escluse` : ''}. Lo ZIP includerà anche sequenza e sceneggiatura come metadati.`;
  $('#publishModal').classList.remove('hidden');
  updatePublishReady();
  $('#publishTitle').focus();
}
function closePublishDialog() {
  if (publishBusy) return;
  $('#publishToken').value = '';
  $('#publishModal').classList.add('hidden');
}
function updatePublishReady() {
  $('#publishConfirm').disabled = publishBusy || supportedPageCount() === 0 || !$('#publishTitle').value.trim() || !$('#publishToken').value.trim();
  $('#publishClose').disabled = publishBusy;
  $('#publishCancel').disabled = publishBusy;
}
function publishProgress(done,total,message) {
  $('#publishProgress').classList.remove('hidden');
  $('#publishProgressBar').style.width = `${Math.round(done/total*100)}%`;
  $('#publishStatus').textContent = message;
}
function decodeGitHubText(content) {
  const binary = atob(String(content || '').replace(/\s/g,''));
  const bytes = new Uint8Array(binary.length);
  for (let i=0;i<binary.length;i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
function encodeGitHubText(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  const chunk = 0x8000;
  for (let i=0;i<bytes.length;i+=chunk) binary += String.fromCharCode(...bytes.subarray(i,Math.min(i+chunk,bytes.length)));
  return btoa(binary);
}
function bufferToGitHubBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i=0;i<bytes.length;i+=chunk) binary += String.fromCharCode(...bytes.subarray(i,Math.min(i+chunk,bytes.length)));
  return btoa(binary);
}
async function githubRequest(path, token, options = {}) {
  const method = options.method || 'GET';
  const encodedPath = path.split('/').map(encodeURIComponent).join('/');
  const query = method === 'GET' ? `?ref=${encodeURIComponent(PUBLISH_TARGET.branch)}` : '';
  const response = await fetch(`${GITHUB_API}/contents/${encodedPath}${query}`, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json'
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try { detail = (await response.json()).message || detail; } catch (_) {}
    throw new Error(`GitHub (${path}): ${detail}`);
  }
  return response.json();
}
async function putGitHubFile(path, content, token, message) {
  return githubRequest(path, token, {method:'PUT',body:{message,content,branch:PUBLISH_TARGET.branch}});
}
function slugifyChapter(value) {
  return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,55) || 'capitolo';
}
async function publishChapter() {
  if (publishBusy) return;
  const token = $('#publishToken').value.trim();
  const title = $('#publishTitle').value.trim();
  const description = $('#publishDescription').value.trim();
  if (!token || !title) { $('#publishStatus').textContent = 'Inserisci il titolo e il token GitHub.'; return; }
  if (title.length > 90 || description.length > 260) { $('#publishStatus').textContent = 'Titolo o descrizione oltre il limite consentito.'; return; }
  if (typeof JSZip === 'undefined') { $('#publishStatus').textContent = 'Non riesco a caricare il lettore ZIP. Ricarica la pagina e riprova.'; return; }
  if (supportedPageCount() === 0) { $('#publishStatus').textContent = 'Aggiungi almeno una tavola JPG, PNG, WEBP o GIF.'; return; }

  publishBusy = true;
  updatePublishReady();
  $('#publishResult').classList.add('hidden');
  $('#publishConfirm').textContent = 'Pubblicazione…';
  $('#publishStatus').textContent = 'Creo l’archivio ZIP del capitolo…';
  try {
    const archive = buildExportZip();
    if (archive.blob.size > MAX_ARCHIVE_BYTES) throw new Error('Lo ZIP supera il limite di 80 MB previsto dalla biblioteca.');
    publishProgress(0, 1, 'Verifico l’archivio ZIP…');
    const zip = await JSZip.loadAsync(archive.blob);
    const fileNames = Object.keys(zip.files).filter(name => {
      const entry = zip.files[name];
      const base = name.split('/').pop();
      return !entry.dir && name.startsWith('tavole/') && base && !base.startsWith('.') && !name.includes('__MACOSX/') && /\.(jpe?g|png|webp|gif|pdf)$/i.test(base);
    }).sort((a,b) => a.localeCompare(b, undefined, {numeric:true,sensitivity:'base'}));
    if (!fileNames.length) throw new Error('Lo ZIP non contiene tavole in un formato pubblicabile.');
    const files = [];
    let totalBytes = 0;
    for (const name of fileNames) {
      const blob = await zip.files[name].async('blob');
      if (blob.size > MAX_PAGE_BYTES) throw new Error(`La tavola ${name} supera il limite di 20 MB.`);
      totalBytes += blob.size;
      if (totalBytes > MAX_ARCHIVE_BYTES) throw new Error('Il contenuto estratto supera il limite di 80 MB.');
      files.push({original:name,blob,ext:name.split('.').pop().toLowerCase(),kind:/\.pdf$/i.test(name)?'pdf':'image'});
    }

    publishProgress(0, files.length+2, `ZIP pronto: ${files.length} tavole · ${Math.round(totalBytes/1024/1024*10)/10} MB. Verifico l’accesso a GitHub…`);
    const headers = {Accept:'application/vnd.github+json',Authorization:`Bearer ${token}`,'X-GitHub-Api-Version':'2022-11-28'};
    const who = await fetch('https://api.github.com/user',{headers});
    if (!who.ok) throw new Error('Token GitHub non valido o scaduto. Verifica il token fine-grained.');
    const repo = await fetch(GITHUB_API,{headers});
    if (!repo.ok) throw new Error('Il token non può accedere a Topoloni-K.O. con i permessi necessari.');
    const manifestFile = await githubRequest(PUBLISH_TARGET.manifest,token);
    let manifest;
    try { manifest = JSON.parse(decodeGitHubText(manifestFile.content)); }
    catch (_) { throw new Error('L’indice pubblico dei capitoli non è leggibile: nessun capitolo è stato pubblicato.'); }
    if (!Array.isArray(manifest.chapters)) throw new Error('Il formato dell’indice pubblico non è valido.');

    const order = manifest.chapters.reduce((max,item)=>Math.max(max,Number(item.order)||0),0)+1;
    const slug = `${slugifyChapter(title)}-${Date.now().toString().slice(-6)}`;
    const folder = `chapters/${slug}`;
    const pageRecords = [];
    const total = files.length + 2;
    for (let i=0;i<files.length;i++) {
      const item = files[i];
      const number = String(i+1).padStart(3,'0');
      const filename = `page-${number}.${item.ext === 'jpeg' ? 'jpg' : item.ext}`;
      const base64 = bufferToGitHubBase64(await item.blob.arrayBuffer());
      await putGitHubFile(`${folder}/${filename}`,base64,token,`Aggiunge ${title} — pagina ${number}`);
      pageRecords.push({file:filename,kind:item.kind});
      publishProgress(i+1,total,`Caricamento delle tavole: ${i+1} di ${files.length}…`);
    }

    const publishedAt = new Date().toISOString();
    const chapterData = {title,description,slug,order,publishedAt,pages:pageRecords};
    await putGitHubFile(`${folder}/chapter.json`,encodeGitHubText(JSON.stringify(chapterData,null,2)),token,`Aggiunge metadati ${title}`);
    publishProgress(files.length+1,total,'Tavole caricate. Aggiorno l’indice pubblico…');
    manifest.chapters.push({title,description,slug,order,publishedAt,pagesCount:pageRecords.length});
    try {
      await githubRequest(PUBLISH_TARGET.manifest,token,{method:'PUT',body:{message:`Pubblica capitolo ${title}`,content:encodeGitHubText(JSON.stringify(manifest,null,2)),sha:manifestFile.sha,branch:PUBLISH_TARGET.branch}});
    } catch (error) {
      throw new Error(`${error.message} Le tavole sono state caricate, ma non sono ancora visibili nella biblioteca: riprova la pubblicazione oppure controlla il repository.`);
    }

    publishProgress(total,total,'Capitolo pubblicato correttamente. GitHub Actions aggiornerà la biblioteca.');
    $('#publishToken').value = '';
    $('#publishResult').classList.remove('hidden');
    $('#publishedChapterLink').href = `https://${PUBLISH_TARGET.owner}.github.io/${encodeURIComponent(PUBLISH_TARGET.repo)}/`;
    $('#publishConfirm').textContent = 'Pubblicato ✓';
    $('#publishStatus').textContent = `“${title}” è stato aggiunto alla biblioteca con ${pageRecords.length} pagine.`;
    showToast('Capitolo inviato a Topoloni K.O.');
  } catch (error) {
    $('#publishStatus').textContent = error.message || 'Errore durante la pubblicazione.';
    $('#publishConfirm').textContent = 'Riprova pubblicazione ↗';
  } finally {
    publishBusy = false;
    updatePublishReady();
    if ($('#publishConfirm').textContent === 'Pubblicazione…') $('#publishConfirm').textContent = 'Crea ZIP e pubblica ↗';
  }
}
function exportBackup() {
  const blob = new Blob([JSON.stringify(state)],{type:'application/json'});
  downloadBlob(blob,`${safeFileName(state.title)}-backup.json`);
  showToast('Backup del progetto scaricato');
}
async function importBackup(file) {
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed || !Array.isArray(parsed.pages)) throw new Error('Formato non valido');
    state = {...defaultState(),...parsed,selectedId:parsed.pages[0]?.id || null};
    render(); scheduleSave(); showToast('Backup ripristinato');
  } catch (error) { showToast('Backup non valido o danneggiato'); }
}

// Main interactions
$('#addBlankButton').addEventListener('click',()=>createPage());
$('#emptyCreate').addEventListener('click',()=>createPage());
$('#pageUpload').addEventListener('change',async event=>{await importImages(event.target.files);event.target.value='';});
$('#uploadToolbar').addEventListener('click',()=>$('#pageUpload').click());
$('#emptyUpload').addEventListener('click',()=>$('#pageUpload').click());
$('#exportButton').addEventListener('click',exportZip);
$('#publishButton').addEventListener('click',openPublishDialog);
$('#publishClose').addEventListener('click',closePublishDialog);
$('#publishCancel').addEventListener('click',closePublishDialog);
$('#publishConfirm').addEventListener('click',publishChapter);
$('#publishTitle').addEventListener('input',updatePublishReady);
$('#publishToken').addEventListener('input',updatePublishReady);
$('#publishModal').addEventListener('click',event=>{if(event.target.id==='publishModal')closePublishDialog();});
window.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('#publishModal').classList.contains('hidden'))closePublishDialog();});
$('#installButton').addEventListener('click', requestInstall);
$('#installClose').addEventListener('click', () => $('#installModal').classList.add('hidden'));
$('#installDismiss').addEventListener('click', () => $('#installModal').classList.add('hidden'));
$('#installPromptButton').addEventListener('click', requestInstall);
$('#installModal').addEventListener('click', event => { if (event.target.id === 'installModal') $('#installModal').classList.add('hidden'); });
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  updateInstallButton();
});
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  updateInstallButton();
  showToast('Comic-Maker installata sul dispositivo');
});

$('#backupButton').addEventListener('click',exportBackup);
$('#restoreButton').addEventListener('click',()=>$('#backupImport').click());
$('#backupImport').addEventListener('change',async event=>{if(event.target.files[0]) await importBackup(event.target.files[0]);event.target.value='';});
$('#moveUp').addEventListener('click',()=>{if(state.selectedId)movePage(state.selectedId,-1);});
$('#moveDown').addEventListener('click',()=>{if(state.selectedId)movePage(state.selectedId,1);});
$('#deletePage').addEventListener('click',deleteSelectedPage);

pageListEl.addEventListener('click',event=>{
  const item=event.target.closest('[data-page-id]'); if(!item)return;
  state.selectedId=item.dataset.pageId; state.activeTab='page'; render();
});
$('#sequenceStrip').addEventListener('click',event=>{
  const item=event.target.closest('[data-page-id]'); if(!item)return;
  state.selectedId=item.dataset.pageId; state.activeTab='page'; render();
});
pageListEl.addEventListener('dragstart',event=>{const item=event.target.closest('[data-page-id]');if(!item)return;draggedId=item.dataset.pageId;event.dataTransfer.effectAllowed='move';});
pageListEl.addEventListener('dragover',event=>{if(event.target.closest('[data-page-id]'))event.preventDefault();});
pageListEl.addEventListener('drop',event=>{
  event.preventDefault(); const target=event.target.closest('[data-page-id]'); if(!target||!draggedId||target.dataset.pageId===draggedId)return;
  const from=state.pages.findIndex(p=>p.id===draggedId),to=state.pages.findIndex(p=>p.id===target.dataset.pageId);
  const [item]=state.pages.splice(from,1);state.pages.splice(to,0,item);state.selectedId=draggedId;draggedId=null;render();scheduleSave();
});
inspectorEl.addEventListener('input',event=>{
  const referenceField = event.target.dataset.referenceField;
  const referenceId = event.target.dataset.referenceId;
  if(referenceField && referenceId) {
    const page = selectedPage(); if(!page)return;
    const index = state.pages.findIndex(item=>item.id===page.id);
    const references = [...(page.references || [])];
    const refIndex = references.findIndex(reference=>String(reference.id)===String(referenceId));
    if(refIndex < 0)return;
    references[refIndex] = {...references[refIndex],[referenceField]:event.target.value};
    state.pages[index] = {...page,references,promptBrief:''};
    scheduleSave();
    return;
  }
  const field=event.target.dataset.field; if(!field)return;
  const page=selectedPage(); if(!page)return;
  let value=event.target.value;
  if(field==='panelCount') value=Number(value);
  const index=state.pages.findIndex(p=>p.id===page.id);
  const changes = { [field]: value };
  if(field !== 'promptBrief') changes.promptBrief = '';
  state.pages[index]={...page,...changes};
  if(field==='title'||field==='chapter'||field==='panelCount') renderPageList();
  refreshInlineGuidance(state.pages[index],field);
  renderSequence(); renderCanvas(); scheduleSave();
});
inspectorEl.addEventListener('change',event=>{
  if(event.target.id==='referenceUpload') {
    importReferenceImages(event.target.files).finally(()=>{event.target.value='';});
    return;
  }
  const referenceField = event.target.dataset.referenceField;
  const referenceId = event.target.dataset.referenceId;
  if(referenceField && referenceId) {
    const page = selectedPage(); if(!page)return;
    const index = state.pages.findIndex(item=>item.id===page.id);
    const references = [...(page.references || [])];
    const refIndex = references.findIndex(reference=>String(reference.id)===String(referenceId));
    if(refIndex < 0)return;
    references[refIndex] = {...references[refIndex],[referenceField]:event.target.value};
    state.pages[index] = {...page,references,promptBrief:''};
    scheduleSave();
    return;
  }
  const field=event.target.dataset.field;
  if(field==='panelCount'){const page=selectedPage();updatePage(page.id,{panelCount:Number(event.target.value)});return;}
  if(['promptBeat','promptShot','promptComposition'].includes(field)){const page=selectedPage();if(page)refreshInlineGuidance(page,field);}
});
inspectorEl.addEventListener('click',event=>{
  const actionButton = event.target.closest('[data-action]');
  const action = actionButton?.dataset.action;
  if(action==='add-reference') { $('#referenceUpload')?.click(); return; }
  if(action==='remove-reference') {
    const page = selectedPage(); if(!page)return;
    const referenceId = actionButton.dataset.referenceId;
    const references = (page.references || []).filter(reference=>String(reference.id)!==String(referenceId));
    updatePage(page.id,{references,promptBrief:''});
    showToast('Reference rimossa');
    return;
  }
  if(action==='prepare-page'){openPromptInChatGPT();return;}
  if(action==='copy-prompt'){copyCurrentPromptBrief();return;}
  if(action==='open-prompt-chatgpt'){openPromptInChatGPT();return;}
  const layout=event.target.closest('[data-layout]');
  if(layout){const page=selectedPage();updatePage(page.id,{layout:layout.dataset.layout,promptBrief:''});return;}
  if(event.target.id==='removeImage'){const page=selectedPage();updatePage(page.id,{imageData:null,imageName:'',imageType:'',width:0,height:0});showToast('Immagine rimossa');}
});

// A simple drag-and-drop target for image files on the canvas.
const canvasStage=$('#canvasStage');
canvasStage.addEventListener('dragover',event=>{if([...event.dataTransfer.types].includes('Files')){event.preventDefault();canvasStage.classList.add('drop-active');}});
canvasStage.addEventListener('dragleave',()=>canvasStage.classList.remove('drop-active'));
canvasStage.addEventListener('drop',async event=>{if(![...event.dataTransfer.types].includes('Files'))return;event.preventDefault();canvasStage.classList.remove('drop-active');await importImages(event.dataTransfer.files);});

(async function init(){
  const saved=await readSavedProject();
  if(saved&&Array.isArray(saved.pages)){state={...defaultState(),...saved};if(!state.selectedId||!state.pages.some(p=>p.id===state.selectedId))state.selectedId=state.pages[0]?.id||null;}
  render();
  if(!('indexedDB' in window)) $('#saveStatus').textContent='IndexedDB non disponibile: usa Backup progetto';
})();

if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', {scope:'./', updateViaCache:'none'})
      .then(registration => {
        registration.update().catch(() => {});
        if (registration.waiting) registration.waiting.postMessage({type:'SKIP_WAITING'});
        console.info('Comic-Maker offline mode ready', registration.scope);
      })
      .catch(error => console.warn('Service Worker non registrato:', error));
  });
}
window.addEventListener('online', () => showToast('Connessione ripristinata'));
window.addEventListener('offline', () => showToast('Sei offline: puoi continuare a modificare il progetto'));
updateInstallButton();

