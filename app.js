'use strict';
const $=id=>document.getElementById(id);
const data = [
  { short: 'TEMPS', items: ['Lent / rapide', 'Accélération / décélération', 'Immobilité', 'Rupture de rythme', 'Accord avec la musique', 'Début identifiable', 'Refrain imposé avec variation de temps', 'Fin identifiable'] },
  { short: 'ESPACE', items: ['Directions', 'Trajectoires', 'Niveaux haut / moyen / bas', 'Occupation de la scène', 'Formations', 'Changement de formation', 'Ligne', 'Colonne', 'Diagonale', 'Cercle', 'V', 'Quinconce', 'Déplacement collectif'] },
  { short: 'ÉNERGIE', items: ['Fluide', 'Saccadé', 'Léger', 'Lourd', 'Explosif', 'Contraste d’énergie'] },
  { short: 'RELATION', items: ['Regards', 'Contact', 'Proximité / éloignement', 'Action / réaction', 'Porté', 'Regard parasite'] },
  { short: 'CORPS', items: ['Amplitude', 'Dissociation', 'Équilibre / déséquilibre', 'Appuis', 'Parties du corps mobilisées', 'Geste parasite'] },
  { short: 'PROCÉDÉ', items: ['Unisson', 'Canon', 'Répétition', 'Miroir', 'Accumulation', 'Alternance', 'Question-réponse'] }
];
let selectionGesture = null;
let selectionArea = null;
const target = $('videoTarget');
let annotations=[],category=0,mark=0,editing=null,videoURL=null,stream=null,rec=null,chunks=[],timer=null,countTimer=null,cameraToken=0,started=0,view='film',waitingWorker=null,recordGeneration=0,knownDuration=0;
const player=$('player'),camera=$('camera');
const formations = ['Ligne', 'Colonne', 'Diagonale', 'Cercle', 'V', 'Quinconce'];
const procedures6 = ['Canon', 'Cascade', 'Lâcher-rattraper', 'Miroir'];
const distractions6 = ['Main dans les cheveux', 'Vêtement réajusté', 'Chaussure réajustée', 'Autre geste parasite'];
const rhythmChanges = ['Arrêt dansé', 'Accélération', 'Ralentissement'];
const rhythmChoices = [...rhythmChanges, 'Temps lent', 'Temps rapide'];
const thirdTimeItems = data[0].items.filter(item => !['Début identifiable','Fin identifiable','Refrain imposé avec variation de temps','Lent / rapide','Accélération / décélération','Rupture de rythme'].includes(item));
thirdTimeItems.push('Refrain imposé', 'Photo de début', 'Photo de fin', 'Hésitation');
const sixthItems = [
  ['Photo de début', 'Photo de fin', 'Refrain imposé', 'Hésitation', 'Regard vers un partenaire pour se vérifier', ...procedures6, 'Unisson', ...rhythmChoices],
  formations,
  ['Léger', 'Lourd', ...distractions6]
];
thirdTimeItems.push(...rhythmChoices);
const originalItems = data.map(group => [...group.items]);
data[0].items.push('Refrain imposé', 'Variation de temps');
sixthItems.forEach((items, i) => { data[i].items = [...new Set([...data[i].items, ...items])]; });
const thirdItems = originalItems.map(items => [...items]);
thirdItems[0] = thirdTimeItems;
thirdItems[1] = [...formations, 'Déplacement collectif'];
thirdItems[3] = [...thirdItems[3].filter(item => item !== 'Regard parasite'), 'Regard vers un partenaire pour se vérifier'];
thirdItems[4] = [...thirdItems[4].filter(item => item !== 'Geste parasite'), ...distractions6];
thirdItems[5].push('Contraste', 'Lâcher-rattraper', 'Rupture');
thirdItems.forEach((items, i) => { data[i].items = [...new Set([...data[i].items, ...items])]; });
function buildRequirements(sixth) {
return [
  { label: sixth ? '1 min 30 de chorégraphie' : '2 min de chorégraphie', target: 1, duration: true, manual: true },
  { label: 'Début · tout le groupe tient sa pose', target: 1, criteria: ['Photo de début'] },
  { label: 'Procédés différents hors unisson', target: 3, distinct: true, criteria: sixth ? procedures6 : thirdItems[5].filter(item => item !== 'Unisson') },
  { label: 'Espace · formations différentes', target: 3, distinct: true, criteria: formations },
  { label: 'Refrain imposé', target: sixth ? 1 : 2, criteria: ['Refrain imposé'] },
  ...(sixth ? [] : [{ label: 'Déplacements collectifs', target: 2, criteria: ['Déplacement collectif'] }]),
  { label: 'Changements de rythme', target: 3, criteria: rhythmChoices, rhythm: true },
  ...(sixth ? [{ label: 'Énergie légère ou lourde', target: 1, criteria: ['Léger', 'Lourd'] }] : []),
  { label: 'Fin · tout le groupe tient sa pose', target: 1, criteria: ['Photo de fin'] },
  { label: 'Aucune hésitation', target: 1, manual: true, criteria: ['Hésitation'] },
  { label: 'Aucun regard de vérification', target: 1, manual: true, criteria: ['Regard vers un partenaire pour se vérifier'] },
  { label: 'Aucun geste parasite', target: 1, manual: true, criteria: distractions6 }
 ];
}
const sixthRequirements = buildRequirements(true);
const thirdRequirements = buildRequirements(false);
const isSixth = () => $('level').querySelector(':checked').value === '0';
const sixthValues = sixthRequirements.map(() => 0);
const thirdValues = thirdRequirements.map(() => 0);
let commandRequirements = thirdRequirements;
let commandValues = thirdValues;
function selectRubric() {
  commandRequirements = isSixth() ? sixthRequirements : thirdRequirements;
  commandValues = isSixth() ? sixthValues : thirdValues;
}
const say=s=>$('message').textContent=s;
const time=n=>{n=Math.max(0,Math.floor(Number(n)||0));return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')};
const length=()=>Number.isFinite(player.duration)&&player.duration>0?player.duration:knownDuration;
const button=(label,fn,cls='')=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.className=cls;b.onclick=fn;return b};
function show(next) {
  if (next !== 'film' && (rec || countTimer)) {
    say('Terminez la captation avant de changer d’étape.');
    return;
  }
  if (next !== 'film' && !videoURL) return;
  if (next !== 'film') releaseCamera();
  view = next;
  say('');
  document.querySelectorAll('nav button').forEach(button => {
    const active = button.dataset.view === view;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  $('film').hidden = view !== 'film';
  $('analysisView').hidden = view !== 'analyze';
  $('transform').hidden = view !== 'transform';
  if (view !== 'analyze') {
    player.pause();
    closeEditor();
  }
  if (view === 'transform') {
    renderSummary();
  }
  document.body.classList.toggle('analyzing', view === 'analyze');
  setNotesOpen(false);
  window.scrollTo(0, 0);
}

document.querySelectorAll('[data-view]').forEach(button => {
  button.onclick = () => show(button.dataset.view);
});
$('resume').onclick = () => show('analyze');

function controls() {
  const hasVideo = Boolean(videoURL);
  document.querySelectorAll('nav button[data-view]:not([data-view="film"])').forEach(button => {
    button.disabled = !hasVideo;
  });
  $('resume').hidden = !hasVideo;
  captureControls();
}

function captureControls() {
  const busy = Boolean(countTimer || rec);
  $('enable').hidden = Boolean(stream);
  $('start').hidden = !stream || Boolean(rec);
  $('start').disabled = busy;
  $('start').textContent = countTimer ? 'Compte à rebours…' : 'Enregistrer';
  $('stop').hidden = !rec;
  $('stop').disabled = rec?.state !== 'recording';
  $('closeCamera').hidden = !stream || Boolean(rec);
  $('closeCamera').textContent = countTimer ? 'Annuler le départ' : 'Fermer la caméra';
  $('import').hidden = Boolean(stream);
  $('reset').hidden = !videoURL && !stream;
  $('audio').disabled = Boolean(stream);
  $('countdown').disabled = busy;
  camera.parentElement.classList.toggle('is-active', Boolean(stream));
}

function releaseCamera() {
  cameraToken++;
  $('enable').disabled = false;
  clearInterval(countTimer);
  countTimer = null;
  clearInterval(timer);
  timer = null;
  if (stream) stream.getTracks().forEach(track => track.stop());
  stream = null;
  camera.srcObject = null;
  $('cameraEmpty').hidden = false;
  $('recordBadge').hidden = true;
  captureControls();
}
function clearVideo(){resetMotion();player.pause();player.removeAttribute('src');player.load();if(videoURL)URL.revokeObjectURL(videoURL);videoURL=null;knownDuration=0;annotations=[];sixthValues.fill(0);thirdValues.fill(0);renderCommand();$('teacherReport').value='';closeEditor();$('annotationFeedback').textContent='';controls();renderNotes();renderClock()}
function resetSession(){recordGeneration++;if(rec&&rec.state!=='inactive'){try{rec.stop()}catch(_){}}rec=null;chunks=[];releaseCamera();clearVideo();$('file').value='';$('audio').checked=false;captureControls();$('filter').value='';show('film');say('Séance effacée.')}
$('reset').onclick=()=>{if(confirm('Effacer la vidéo, les repères et le bilan de cette séance ?'))resetSession()};
$('import').onclick = () => $('file').click();

async function enable() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    say('Caméra indisponible. Vous pouvez importer une vidéo autorisée.');
    return;
  }
  const token = ++cameraToken;
  $('enable').disabled = true;
  try {
    const source = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 25, max: 30 }
      },
      audio: $('audio').checked
    });
    if (token !== cameraToken || view !== 'film') {
      source.getTracks().forEach(track => track.stop());
      return;
    }
    stream = source;
    camera.srcObject = source;
    $('cameraEmpty').hidden = true;
    captureControls();
    say('');
  } catch (_) {
    if (token === cameraToken) {
      captureControls();
      say('Caméra inaccessible. Vérifiez les autorisations du navigateur.');
    }
  } finally {
    if (token === cameraToken) $('enable').disabled = false;
  }
}
$('enable').onclick = enable;
$('closeCamera').onclick = () => {
  releaseCamera();
  say('');
};

function loadVideo(blob,estimated=0){clearVideo();knownDuration=estimated;videoURL=URL.createObjectURL(blob);player.src=videoURL;player.load();controls();renderClock();show('analyze')}
$('file').onchange=()=>{const f=$('file').files[0];if(!f)return;if(rec&&rec.state!=='inactive'||countTimer){say('Terminez la captation en cours.');$('file').value='';return}if(f.size>250*1024*1024){say('Vidéo trop volumineuse (250 Mo maximum).');$('file').value='';return}if(videoURL&&!confirm('Remplacer la vidéo ? Les repères et le bilan seront effacés.')){$('file').value='';return}releaseCamera();loadVideo(f);$('file').value=''};
function beginRecording(){if(!stream)return;const g=++recordGeneration;const parts=[];try{const types=['video/mp4','video/webm;codecs=vp8','video/webm'];const type=types.find(t=>MediaRecorder.isTypeSupported?.(t));const options={videoBitsPerSecond:2200000};if(type)options.mimeType=type;const r=new MediaRecorder(stream,options);rec=r;chunks=parts;r.ondataavailable=e=>{if(g===recordGeneration&&e.data.size)parts.push(e.data)};r.onerror=()=>{if(g===recordGeneration){recordGeneration++;rec=null;chunks=[];releaseCamera();say('Erreur d’enregistrement. Réessayez.')}};r.onstop=()=>{if(g!==recordGeneration)return;const d=(Date.now()-started)/1000;const blob=new Blob(parts,{type:r.mimeType||parts[0]?.type||'video/mp4'});parts.length=0;chunks=[];rec=null;releaseCamera();if(blob.size)loadVideo(blob,d);else say('Aucune vidéo capturée. Réessayez.')};r.start(1000);started=Date.now();$('recordBadge').hidden=false;$('recordTime').textContent='00:00';captureControls();timer=setInterval(()=>{const d=(Date.now()-started)/1000;$('recordTime').textContent=time(d);if(d>=180&&r.state==='recording')r.stop()},200);say('')}catch(e){rec=null;releaseCamera();say('Enregistrement non disponible : essayez une vidéo autorisée.')}}
$('start').onclick=()=>{if(!stream)return;if(videoURL&&!confirm('Remplacer la vidéo ? Les repères et le bilan seront effacés.'))return;let n=Number($('countdown').querySelector(':checked').value);$('start').disabled=true;if(!n){beginRecording();return}$('recordBadge').hidden=false;$('recordTime').textContent=n;countTimer=setInterval(()=>{n--;if(n<=0){clearInterval(countTimer);countTimer=null;beginRecording()}else $('recordTime').textContent=n},1000);captureControls()};
$('stop').onclick=()=>{if(rec?.state==='recording'){rec.stop();$('stop').disabled=true;say('Préparation de la vidéo…')}};
function seekTo(n){if(videoURL&&Number.isFinite(n)){try{player.currentTime=Math.max(0,Math.min(length()||n,n))}catch(_){say('Recherche indisponible sur ce format.')}}}
function renderClock(){const d=length();$('now').textContent=time(player.currentTime);$('duration').textContent=time(d);$('seek').max=d||1;$('seek').value=player.currentTime||0;$('cursor').style.left=(d?Math.min(100,player.currentTime/d*100):0)+'%';}
player.ontimeupdate = renderClock;
player.ondurationchange = () => {
  renderClock();
  renderNotes();
  if (view === 'transform') renderCommandDuration();
};
player.onloadedmetadata = player.ondurationchange;
player.onpause = () => { $('play').textContent = '▶ Lecture'; };
player.onplay = () => {
  closeEditor();
  $('play').textContent = '❚❚ Pause';
};
player.onerror = () => {
  if (videoURL) say('Format vidéo non lisible sur ce navigateur. Essayez une autre vidéo.');
};
$('play').onclick = () => {
  if (player.paused) player.play().catch(() => say('Lecture impossible pour ce format.'));
  else player.pause();
};
$('back').onclick = () => seekTo(player.currentTime - 5);
$('forward').onclick = () => seekTo(player.currentTime + 5);
$('seek').oninput = event => seekTo(Number(event.target.value));
$('speed').onchange = event => {
  try { player.playbackRate = Number(event.target.value); }
  catch (_) { say('Vitesse indisponible sur cet appareil.'); }
};

function selectScene(area = null) {
  if (!videoURL) return;
  player.pause();
  closeEditor();
  setNotesOpen(false);
  selectionArea = area;
  $('annotationFeedback').textContent = '';
  $('categories').hidden = false;
  $('selectionHint').hidden = true;
}

function videoFrame() {
  const bounds = target.getBoundingClientRect();
  if (!bounds.width || !bounds.height || !player.videoWidth || !player.videoHeight) return null;
  const scale = Math.min(bounds.width / player.videoWidth, bounds.height / player.videoHeight);
  const width = player.videoWidth * scale;
  const height = player.videoHeight * scale;
  const left = (bounds.width - width) / 2;
  const top = (bounds.height - height) / 2;
  return { x: bounds.left + left, y: bounds.top + top, left, top, width, height };
}

function gestureArea(event, gesture) {
  const { frame, start } = gesture;
  const x = Math.max(0, Math.min(1, (event.clientX - frame.x) / frame.width));
  const y = Math.max(0, Math.min(1, (event.clientY - frame.y) / frame.height));
  const width = Math.abs(x - start.x);
  const height = Math.abs(y - start.y);
  if (width * frame.width < 8 || height * frame.height < 8) {
    return { ...start, width: 0, height: 0 };
  }
  return { x: Math.min(start.x, x), y: Math.min(start.y, y), width, height };
}

function clearGesture() {
  selectionGesture = null;
  $('dragPreview').hidden = true;
}

target.onpointerdown = event => {
  if (!videoURL || !event.isPrimary || event.button !== 0) return;
  const frame = videoFrame();
  if (!frame) return;
  const x = (event.clientX - frame.x) / frame.width;
  const y = (event.clientY - frame.y) / frame.height;
  if (x < 0 || x > 1 || y < 0 || y > 1) return;
  player.pause();
  selectionGesture = { id: event.pointerId, frame, start: { x, y } };
  target.setPointerCapture(event.pointerId);
};

target.onpointermove = event => {
  if (selectionGesture?.id !== event.pointerId) return;
  const area = gestureArea(event, selectionGesture);
  const preview = $('dragPreview');
  preview.hidden = !area.width;
  if (preview.hidden) return;
  const { frame } = selectionGesture;
  preview.style.left = frame.left + area.x * frame.width + 'px';
  preview.style.top = frame.top + area.y * frame.height + 'px';
  preview.style.width = area.width * frame.width + 'px';
  preview.style.height = area.height * frame.height + 'px';
};

target.onpointerup = event => {
  if (selectionGesture?.id !== event.pointerId) return;
  selectScene(gestureArea(event, selectionGesture));
};
target.onlostpointercapture = event => {
  if (selectionGesture?.id === event.pointerId) clearGesture();
};
target.onpointercancel = target.onlostpointercapture;
window.addEventListener('resize', clearGesture);

$('wholeScene').onclick = () => {
  selectScene();
  $('categories').firstElementChild?.focus({ preventScroll: true });
};

function fillCategories() {
  const visible = Number($('level').querySelector(':checked').value) === 0 ? 3 : data.length;
  const editorOpen = !$('tools').hidden;
  $('categories').replaceChildren();
  data.forEach((item, index) => {
    const selected = editorOpen && index === category;
    if (index >= visible && !selected) return;
    const choice = button(item.short, () => {
      if (!videoURL) return;
      player.pause();
      if (!editing) seekTo(mark);
      setNotesOpen(false);
      $('tools').hidden = false;
      selectCategory(index);
      openEditor();
    }, selected ? 'selected' : '');
    choice.setAttribute('aria-controls', 'tools');
    choice.setAttribute('aria-expanded', String(selected));
    $('categories').append(choice);
  });
}

function selectCategory(index, selected = null) {
  category = index;
  $('tools').setAttribute('aria-label', data[index].short);
  fillCategories();
  const choices = $('criteria');
  choices.replaceChildren();
  data[category].items.forEach((label, itemIndex) => {
    const thirdLevel = $('level').querySelector(':checked').value === '1';
    const visibleItems = isSixth() ? sixthItems[category] : thirdLevel ? thirdItems[category] : originalItems[category];
    if (!visibleItems?.includes(label)) return;
    const choice = button(label, () => saveObservation(itemIndex), itemIndex === selected ? 'selected' : '');
    choices.append(choice);
  });
}

$('level').onchange = () => { resetMotion(); selectRubric(); closeEditor(); };
data.forEach((item, index) => {
  const option = document.createElement('option');
  option.value = index;
  option.textContent = item.short;
  $('filter').append(option);
});
$('filter').onchange = renderNotes;

function openEditor() {
  $('annotationFeedback').textContent = '';
  $('tools').scrollTop = 0;
  $('criteria').firstElementChild?.focus({ preventScroll: true });
}

function closeEditor(returnFocus = false) {
  $('tools').hidden = true;
  $('categories').hidden = true;
  $('selectionHint').hidden = false;
  clearGesture();
  selectionArea = null;
  editing = null;
  mark = player.currentTime || 0;
  fillCategories();
  if (returnFocus) $('wholeScene').focus({ preventScroll: true });
}

function setNotesOpen(open) {
  $('notesPanel').hidden = !open || !annotations.length;
  $('toggleNotes').setAttribute('aria-expanded', String(!$('notesPanel').hidden));
}

$('toggleNotes').onclick = () => {
  const open = $('notesPanel').hidden;
  if (open) closeEditor();
  setNotesOpen(open);
  (open ? $('closeNotes') : $('toggleNotes')).focus({ preventScroll: true });
};
$('closeNotes').onclick = () => {
  setNotesOpen(false);
  $('toggleNotes').focus({ preventScroll: true });
};
$('cancelEdit').onclick = () => closeEditor(true);
function saveObservation(criterion) {
  if (!videoURL || $('tools').hidden) return;
  player.pause();
  const observation = {
    id: editing ?? (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)),
    category,
    criterion,
    start: mark,
    area: selectionArea
  };
  if (editing === null) annotations.push(observation);
  else annotations = annotations.map(item => item.id === editing ? { ...item, ...observation } : item);
  closeEditor(true);
  renderNotes();
  $('annotationFeedback').textContent = 'Repère enregistré.';
}

function edit(observation) {
  show('analyze');
  player.pause();
  seekTo(observation.start);
  editing = observation.id;
  mark = observation.start;
  selectionArea = observation.area ?? null;
  $('categories').hidden = false;
  $('selectionHint').hidden = true;
  $('tools').hidden = false;
  selectCategory(observation.category, observation.criterion);
  openEditor();
}

function label(a){return data[a.category].items[a.criterion]}function renderNotes(){const selected=$('filter').value;const filtered=annotations.filter(a=>selected===''||Number(selected)===a.category).sort((a,b)=>a.start-b.start);$('notes').replaceChildren();$('timeline').querySelectorAll('.marker').forEach(x=>x.remove());const d=length();for(const a of filtered){if(d>0){const m=button('',()=>jumpToObservation(a),'marker');m.style.left=Math.min(100,Math.max(0,a.start/d*100))+'%';m.title=time(a.start)+' · '+label(a);m.setAttribute('aria-label',m.title);$('timeline').append(m)}const row=document.createElement('div');row.className='note';const b=button(time(a.start)+' · '+label(a),()=>jumpToObservation(a),'jump');const small=document.createElement('small');small.textContent=data[a.category].short;b.append(small);row.append(b,button('Modifier',()=>edit(a)),button('×',()=>{annotations=annotations.filter(x=>x.id!==a.id);if(editing===a.id)closeEditor();renderNotes()}));row.lastChild.setAttribute('aria-label','Supprimer '+label(a));$('notes').append(row)}if(!filtered.length){const p=document.createElement('p');p.className='muted';p.textContent='Aucun repère pour ce critère.';$('notes').append(p)}$('timeline').hidden=!d||!filtered.length;$('toggleNotes').hidden=!annotations.length;if(!annotations.length)setNotesOpen(false)}
function jumpToObservation(observation) {
  closeEditor();
  player.pause();
  mark = observation.start;
  seekTo(mark);
}

function renderCommandDuration() {
  const duration = length();
  $('commandDuration').textContent = duration > 0 ? 'Vidéo · ' + time(duration) : '';
}

function progressState(value, target) {
  if (value === 0) return 'missing';
  return value === target ? 'complete' : 'partial';
}

function commandEvidence(requirement) {
  return annotations.filter(observation => requirement.criteria?.includes(label(observation)))
    .sort((first, second) => first.start - second.start);
}

function countRhythmChanges(evidence) {
  const moments = new Map();
  for (const mark of evidence) {
    if (!moments.has(mark.start)) moments.set(mark.start, new Set());
    moments.get(mark.start).add(label(mark));
  }

  let previousTempo;
  let changes = 0;
  for (const observations of moments.values()) {
    const slow = observations.has('Temps lent');
    const fast = observations.has('Temps rapide');
    const tempo = slow === fast ? undefined : slow ? 'lent' : 'rapide';
    const explicitChange = rhythmChanges.some(change => observations.has(change));
    if (explicitChange || (tempo && previousTempo && tempo !== previousTempo)) changes++;
    if (explicitChange || tempo) previousTempo = tempo;
  }
  return changes;
}

function commandProgress(index, evidence = commandEvidence(commandRequirements[index])) {
  const requirement = commandRequirements[index];
  if (requirement.rhythm) return Math.min(requirement.target, countRhythmChanges(evidence));
  if (requirement.manual) return evidence.length ? 0 : commandValues[index];
  const countable = evidence.filter(observation => !requirement.countable || requirement.countable.includes(label(observation)));
  const counted = new Set(countable.map(observation => requirement.distinct ? label(observation) : label(observation) + ':' + observation.start));
  return Math.min(requirement.target, counted.size);
}

function updateCommandGauge(card, index, evidence) {
  const { target, manual } = commandRequirements[index];
  const value = commandProgress(index, evidence);
  card.dataset.state = progressState(value, target);
  card.querySelector('progress').value = value;
  card.querySelector('output').textContent = target > 1 ? value + ' / ' + target
    : value ? 'Validé' : manual && !evidence.length ? 'À vérifier' : 'Manquant';
}

function observationLink(observation) {
  return button(time(observation.start) + ' · ' + label(observation), () => {
    show('analyze');
    jumpToObservation(observation);
  });
}

function renderCommand() {
  const checklist = $('commandChecklist');
  checklist.replaceChildren();
  commandRequirements.forEach((requirement, index) => {
    const { label, target, duration, manual } = requirement;
    const evidence = commandEvidence(requirement);
    const card = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = target > 1 ? target + ' × ' + label : label;
    const reading = document.createElement('div');
    reading.className = 'command-reading';
    const progress = document.createElement('progress');
    progress.max = target;
    progress.setAttribute('aria-label', label);
    const output = document.createElement('output');
    reading.append(progress, output);
    card.append(legend, reading);

    if (evidence.length) {
      const links = document.createElement('div');
      links.className = 'command-evidence';
      links.append(...evidence.map(observationLink));
      card.append(links);
    }

    if (manual && !evidence.length) {
      const choices = document.createElement('div');
      choices.className = 'command-choices';
      const choice = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = Boolean(commandValues[index]);
      const text = document.createElement('span');
      text.textContent = 'Valider après vérification';
      input.onchange = () => {
        commandValues[index] = Number(input.checked);
        updateCommandGauge(card, index, evidence);
        renderReadiness();
      };
      choice.append(input, text);
      choices.append(choice);
      card.append(choices);
    }
    if (duration) {
      const actual = document.createElement('small');
      actual.id = 'commandDuration';
      actual.className = 'muted';
      card.append(actual);
    }
    checklist.append(card);
    updateCommandGauge(card, index, evidence);
  });

  const extra = annotations.filter(observation => !commandRequirements.some(requirement =>
    requirement.criteria?.includes(label(observation))));
  $('extraObservations').hidden = !extra.length;
  $('extraObservationLinks').replaceChildren(...extra.map(observationLink));
}

$('reviewVideo').onclick = () => show('analyze');

function renderReadiness() {
  selectRubric();
  const commandActive = $('level').querySelector(':checked').value !== '2';
  $('commandPanel').hidden = !commandActive;
  $('reviewVideo').hidden = !commandActive;
  $('observedPanel').hidden = commandActive;
  $('readinessProgress').hidden = commandActive;
  $('readinessCounts').hidden = commandActive;
  $('readinessTitle').textContent = commandActive ? (isSixth() ? 'Commande de 6e' : 'Commande de 3e') : 'Préparation à l’évaluation';

  let percent;
  if (commandActive) {
    const progress = commandRequirements.reduce((sum, requirement, index) =>
      sum + commandProgress(index) / requirement.target, 0);
    percent = Math.floor(progress * 100 / commandRequirements.length);
  } else {
    const positive = annotations.filter(item => item.assessment === 'positive').length;
    const improve = annotations.filter(item => item.assessment === 'improve').length;
    const classified = positive + improve;
    const done = classified + Number(positive > 0) + Number(improve > 0);
    percent = Math.floor(done * 100 / (annotations.length + 2));
    $('readinessProgress').value = percent;
    $('readinessProgress').dataset.state = progressState(percent, 100);
    $('readinessCounts').textContent = positive + ' positifs · ' + improve + ' à améliorer · ' +
      (annotations.length - classified) + ' à classer';
  }
  $('readinessStatus').textContent = percent === 100
    ? '100 % · Prêt pour l’évaluation'
    : percent + ' % · Préparation en cours';
}

function renderSummary() {
  renderReadiness();
  if (!$('commandPanel').hidden) {
    renderCommand();
    renderCommandDuration();
  }
  const summary = $('summary');
  summary.replaceChildren();
  if ($('observedPanel').hidden) return;
  if (!annotations.length) {
    const message = document.createElement('p');
    message.className = 'muted';
    message.textContent = 'Aucun critère observé.';
    summary.append(message);
    return;
  }

  data.forEach((item, index) => {
    const observed = annotations.filter(observation => observation.category === index)
      .sort((first, second) => first.start - second.start);
    if (!observed.length) return;
    const group = document.createElement('section');
    const heading = document.createElement('h4');
    heading.textContent = item.short;
    const list = document.createElement('ul');
    for (const observation of observed) {
      const row = document.createElement('li');
      row.append(observationLink(observation));
      const assessment = document.createElement('select');
      assessment.setAttribute('aria-label', 'Classer ' + label(observation) + ' à ' + time(observation.start));
      for (const [value, text] of [['', 'À classer'], ['positive', 'Point positif'], ['improve', 'À améliorer']]) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = text;
        assessment.append(option);
      }
      assessment.value = observation.assessment ?? '';
      assessment.onchange = () => {
        observation.assessment = assessment.value;
        renderReadiness();
      };
      row.append(assessment);
      list.append(row);
    }
    group.append(heading, list);
    summary.append(group);
  });
}

$('privacyBtn').onclick=()=>{if($('privacyDialog').showModal)$('privacyDialog').showModal();else $('privacyDialog').setAttribute('open','')};$('closePrivacy').onclick=()=>{if($('privacyDialog').close)$('privacyDialog').close();else $('privacyDialog').removeAttribute('open')};
window.addEventListener('pagehide',()=>{recordGeneration++;if(rec&&rec.state!=='inactive')try{rec.stop()}catch(_){}rec=null;chunks=[];releaseCamera();clearVideo();$('file').value='';captureControls();show('film')});
if('serviceWorker'in navigator){navigator.serviceWorker.register('./sw.js').then(reg=>{const offer=()=>{if(reg.waiting&&navigator.serviceWorker.controller){waitingWorker=reg.waiting;$('update').hidden=false}};offer();reg.addEventListener('updatefound',()=>{reg.installing?.addEventListener('statechange',offer)});$('update').onclick=()=>{if(!waitingWorker)return;if(rec&&rec.state!=='inactive'||countTimer){say('Terminez la captation avant la mise à jour.');return}if((videoURL||stream)&&!confirm('La mise à jour effacera la séance. Continuer ?'))return;resetSession();navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});waitingWorker.postMessage('ACTIVATE')}}).catch(()=>say('Mode hors connexion non disponible pour le moment.'))}
// Compare small frames during normal playback on the tablet.
const refrainProfiles = {"BLANC BLEU":[7,21,62,88,138,157,145,109,115,66,31,47,76,49,35,35,63,69,57,61,97,93,85,70,48,40,65,74,98,100,122,126,168,165,188,186,143,71,72,96,128,164,168,38,61,24],"BLANC":[0,0,7,20,52,38,35,28,30,30,31,28,37,28,10,3,10,11,15,6,48,37,42,45,41,31,36,41,21,13,12,2,0,12,6,6,7,6,5,7,16,16,100,141,136,95,91,104,159,128,93,90,42,108,78,102,95,87,90,52,28,15],"ROUGE":[0,0,7,7,3,41,67,49,26,13,63,68,94,87,78,41,16,42,83,107,127,101,53,44,39,31,0,0,10,2,6,2,0,0]};
const thirdRefrainParts = [[149,199,120,221,86,92,47,34,6,26,26,134,174,98,155,178,109,91,178,184,80,125,158,184,48,137,143,105,147,166,160,35,22,2,21,48,51,60,45,50,45,54],[14,14,13,36,109,201,193,218,137,38,160,262,227,159,117,80,187,221,200,103,28,37,44,67,51,74,69,74,192,208,238,246,124,191,223,216,220,173,153,263,248,215,172,131,42],[146,205,233,222,145,161,171,157,110,149,211,256,246,250,214,153,56,77,114,209,239,196,113,212,144,139,172,143,145,156,301,250],[170,256,281,249,165,176,216,204,191,196,159,203,218,227,238,283,164,216,263,284,222,176,133,182,235,275,244,231,206,217,189,223,200,128,165,261,257,277,274,257,205,194,151,155,82,26]];
function thirdRefrainStart(samples, end, index = thirdRefrainParts.length - 1) {
  if (index < 0) return end;
  const part = thirdRefrainParts[index];
  for (const speed of [1, 0.85, 1.15]) {
    if (!matchesMovement(samples, end, part, speed)) continue;
    const start = thirdRefrainStart(samples, end - part.length / (4 * speed), index - 1);
    if (start !== null) return start;
  }
  return null;
}

const refrainHistory = [];
let lastRefrain = -Infinity;

function matchesMovement(samples, end, profile, speed) {
  const duration = profile.length / (4 * speed);
  const start = end - duration;
  if (!samples.length || samples[0].at > start + 0.35) return false;
  let x = 0, y = 0, xx = 0, yy = 0, xy = 0, cursor = 0;
  for (let i = 0; i < profile.length; i++) {
    const at = start + (i + 1) / (4 * speed);
    while (cursor + 1 < samples.length && Math.abs(samples[cursor + 1].at - at) < Math.abs(samples[cursor].at - at)) cursor++;
    if (Math.abs(samples[cursor].at - at) > 0.5) return false;
    const a = profile[i], b = samples[cursor].count;
    x += a; y += b; xx += a*a; yy += b*b; xy += a*b;
  }
  const n = profile.length;
  const norm = Math.sqrt((n*xx-x*x)*(n*yy-y*y));
  return norm > 0 && (n*xy-x*y)/norm >= 0.70;
}

function refrainStart(samples, end, remaining = Object.keys(refrainProfiles)) {
  if (!remaining.length) return end;
  for (const name of remaining) {
    const profile = refrainProfiles[name];
    for (const speed of [1, 0.85, 1.15]) {
      if (!matchesMovement(samples, end, profile, speed)) continue;
      const start = refrainStart(samples, end - profile.length/(4*speed), remaining.filter(item => item !== name));
      if (start !== null) return start;
    }
  }
  return null;
}

const sample = document.createElement('canvas');
sample.width = 64;
sample.height = 36;
const pixels = sample.getContext('2d', { willReadFrequently: true });
const suggestions = [];
const seenMotion = new Set();
let previousFrame, previousMotion, lastSample = -1;
function resetMotion() {
  refrainHistory.length = 0;
  lastRefrain = -Infinity;
  suggestions.length = 0;
  seenMotion.clear();
  previousFrame = previousMotion = undefined;
  lastSample = -1;
  showSuggestion();
}
function showSuggestion() {
  const next = suggestions[0];
  $('motionSuggestion').hidden = !next;
  if (next) $('motionSuggestion').textContent = time(next.at) + ' · ' + next.name + ' ?';
}
$('motionSuggestion').onclick = () => {
  const next = suggestions.shift();
  showSuggestion();
  player.pause();
  closeEditor();
  mark = next.at;
  seekTo(mark);
  $('selectionHint').hidden = true;
  $('categories').hidden = $('tools').hidden = false;
  selectCategory(next.category);
  openEditor();
};
player.addEventListener('seeking', () => { refrainHistory.length = 0; lastRefrain = -Infinity; previousFrame = previousMotion = undefined; lastSample = -1; });
player.addEventListener('timeupdate', () => {
  const at = player.currentTime;
  if (!pixels || player.paused || player.seeking || player.readyState < 2 || view !== 'analyze' || at - lastSample < 0.22) return;
  pixels.drawImage(player, 0, 0, 64, 36);
  const frame = pixels.getImageData(0, 0, 64, 36).data;
  if (previousFrame && at - lastSample < 0.75) {
    let count = 0, horizontal = 0;
    for (let i = 0; i < frame.length; i += 4) {
      if (Math.abs(frame[i+1] - previousFrame[i+1]) < 22) continue;
      count++;
      horizontal += (i / 4) % 64;
    }
    if ($('level').querySelector(':checked').value !== '2') {
      refrainHistory.push({at, count});
      while (refrainHistory[0].at < at - 50) refrainHistory.shift();
      if (at - lastRefrain > 25) {
        const start = isSixth() ? refrainStart(refrainHistory, at) : thirdRefrainStart(refrainHistory, at);
        if (start !== null) {
          lastRefrain = at;
          suggestions.unshift({at: Math.max(0, start), name: 'Refrain imposé', category: 0});
          showSuggestion();
        }
      }
    }
    const center = count ? horizontal / count : 0;
    if (previousMotion) {
      let name, category = 0;
      if (previousMotion.count > 65 && count < 10) name = 'Arrêt dansé';
      else if (count > 65 && previousMotion.count > 10 && count > 2.6 * previousMotion.count) name = 'Accélération';
      else if (previousMotion.count > 65 && count >= 10 && count < 0.38 * previousMotion.count) name = 'Ralentissement';
      else if (Math.min(count, previousMotion.count) > 25 && Math.abs(center - previousMotion.center) > 9) {
        name = 'Changement d’espace';
        category = 1;
      }
      const key = name + ':' + Math.floor(at / 3);
      if (name && !seenMotion.has(key)) {
        seenMotion.add(key);
        suggestions.push({ at, name, category });
        showSuggestion();
      }
    }
    previousMotion = { count, center };
  } else previousMotion = undefined;
  previousFrame = frame;
  lastSample = at;
});
renderCommand();fillCategories();controls();renderNotes();renderClock();