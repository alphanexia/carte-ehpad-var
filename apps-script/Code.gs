/**
 * CARTE DES EHPAD — lien Google Sheets ⇄ carte web
 * ------------------------------------------------
 * À coller dans le Sheets : Extensions → Apps Script → remplacer tout le contenu → Enregistrer.
 *
 * Ce que fait ce script :
 *  • Ajoute un menu « 🗺️ Carte » dans le Sheets.
 *  • Géolocalise chaque adresse avec la Géoplateforme IGN (service public, gratuit) et écrit
 *    Commune / Latitude / Longitude / Géoloc / Adresse trouvée dans des colonnes à droite.
 *  • Publie un flux de données lu par la carte (onglet privé : seules les colonnes de
 *    CHAMPS_PUBLICS sortent du Sheets).
 *
 * Corriger une position : coller « 43.1234, 5.9876 » (clic droit dans Google Maps → copier les
 * coordonnées) dans la colonne « Position manuelle ». Elle sera prioritaire.
 */

const CONFIG = {
  ONGLET: 'Prospection',               // nom de l'onglet à lire (si introuvable : 1er onglet)
  URL_CARTE: 'https://alphanexia.github.io/carte-ehpad-var/',
  // Données envoyées à la carte. La page web est publique : ne pas ajouter 'commentaires',
  // 'contact' ou 'interlocuteur' si ces infos doivent rester internes.
  CHAMPS_PUBLICS: ['entite', 'nom', 'adresse', 'telephone', 'email', 'statut', 'retour', 'date'],
  MAX_GEOCODAGES_PAR_APPEL: 40,        // limite par chargement de carte (le reste suit au suivant)
};

// Reconnaissance des colonnes d'après leur titre (insensible aux accents / majuscules).
const COLONNES = {
  entite: /^entite/,
  nom: /^nom de l.?etablissement|^etablissement|^nom$/,
  adresse: /^adresse$|^adresse postale/,
  email: /^e-?mail|^courriel/,
  telephone: /^tel/,
  contact: /^nom du contact/,
  retour: /^retour/,
  statut: /^statut/,
  date: /^date/,
  commentaires: /^comment/,
  interlocuteur: /^nom de l.?interlocuteur/,
};

const GEO = ['Commune', 'Latitude', 'Longitude', 'Géoloc', 'Adresse trouvée', 'Position manuelle (lat, lon)'];

/* ---------------- Menu ---------------- */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('🗺️ Carte')
    .addItem('🔄 Mettre à jour la carte', 'menuMettreAJour')
    .addItem('🔁 Tout re-géolocaliser', 'menuToutRefaire')
    .addSeparator()
    .addItem('⚡ Géoloc automatique pendant la saisie', 'menuActiverAuto')
    .addItem('🌐 Ouvrir la carte', 'menuOuvrirCarte')
    .addToUi();
}

function menuMettreAJour() {
  const r = synchroniser_({ forcer: false, max: 500 });
  SpreadsheetApp.getActive().toast(resume_(r), '🗺️ Carte à jour', 8);
}

function menuToutRefaire() {
  const ui = SpreadsheetApp.getUi();
  if (ui.alert('Re-géolocaliser toutes les adresses ?',
      'Les positions manuelles sont conservées.', ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  const r = synchroniser_({ forcer: true, max: 1000 });
  SpreadsheetApp.getActive().toast(resume_(r), '🗺️ Carte à jour', 8);
}

function menuActiverAuto() {
  const id = SpreadsheetApp.getActive().getId();
  const deja = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'auto_');
  if (!deja) ScriptApp.newTrigger('auto_').forSpreadsheet(id).onEdit().create();
  SpreadsheetApp.getActive().toast('Chaque nouvelle adresse sera localisée dès sa saisie.', '⚡ Activé', 6);
}

function menuOuvrirCarte() {
  const url = CONFIG.URL_CARTE;
  const html = HtmlService.createHtmlOutput(
    '<script>window.open(' + JSON.stringify(url) + ',"_blank");google.script.host.close();</script>' +
    '<p style="font-family:sans-serif">Si rien ne s\'ouvre : <a target="_blank" href="' + url + '">' + url + '</a></p>'
  ).setWidth(420).setHeight(90);
  SpreadsheetApp.getUi().showModalDialog(html, 'Ouverture de la carte…');
}

function auto_(e) {
  try {
    const sh = e.range.getSheet();
    if (sh.getName() !== feuille_().getName() || e.range.getRow() < 2) return;
    synchroniser_({ forcer: false, max: 20 });
  } catch (err) { console.warn(err); }
}

function resume_(r) {
  return r.total + ' établissements · ' + r.nouveaux + ' localisés à l\'instant' +
    (r.aVerifier ? ' · ' + r.aVerifier + ' à vérifier (colonne Géoloc)' : '');
}

/* ---------------- Flux pour la carte ---------------- */

function doGet(e) {
  const p = (e && e.parameter) || {};
  let res;
  const lock = LockService.getScriptLock();
  if (lock.tryLock(15000)) {
    try { res = synchroniser_({ forcer: false, max: CONFIG.MAX_GEOCODAGES_PAR_APPEL }); }
    finally { lock.releaseLock(); }
  } else {
    res = synchroniser_({ forcer: false, max: 0 });
  }
  const out = JSON.stringify({
    ok: true,
    titre: SpreadsheetApp.getActive().getName(),
    maj: new Date().toISOString(),
    lignes: res.lignes,
  });
  if (p.callback && /^[\w.$]+$/.test(p.callback)) {
    return ContentService.createTextOutput(p.callback + '(' + out + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(out).setMimeType(ContentService.MimeType.JSON);
}

/* ---------------- Cœur : lecture + géocodage ---------------- */

function feuille_() {
  const ss = SpreadsheetApp.getActive();
  return ss.getSheetByName(CONFIG.ONGLET) || ss.getSheets()[0];
}

function norm_(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[’`]/g, "'").toLowerCase().trim();
}

function synchroniser_(opt) {
  const sh = feuille_();
  const lastCol = Math.max(sh.getLastColumn(), 1);
  let entetes = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0];

  // Ajoute les colonnes géo manquantes à droite.
  const manquantes = GEO.filter(g => entetes.indexOf(g) === -1);
  if (manquantes.length) {
    const r = sh.getRange(1, entetes.length + 1, 1, manquantes.length);
    r.setValues([manquantes]).setFontWeight('bold').setBackground('#e8f0fe');
    entetes = entetes.concat(manquantes);
  }
  const col = {};
  entetes.forEach((h, i) => {
    const n = norm_(h);
    Object.keys(COLONNES).forEach(k => { if (col[k] === undefined && COLONNES[k].test(n)) col[k] = i; });
  });
  GEO.forEach(g => { col[g] = entetes.indexOf(g); });

  const nbLignes = sh.getLastRow() - 1;
  const res = { total: 0, nouveaux: 0, aVerifier: 0, lignes: [] };
  if (nbLignes < 1) return res;

  const plage = sh.getRange(2, 1, nbLignes, entetes.length);
  const aff = plage.getDisplayValues();
  const val = plage.getValues();
  const notes = sh.getRange(2, col['Géoloc'] + 1, nbLignes, 1).getNotes();

  // 1) Repère les lignes à (re)géolocaliser.
  const aFaire = [];
  aff.forEach((ligne, i) => {
    const nom = ligne[col.nom] || '';
    const adresse = (ligne[col.adresse] || '').replace(/\s+/g, ' ').trim();
    if (!nom && !adresse) return;
    const manuel = parseLatLon_(ligne[col['Position manuelle (lat, lon)']]);
    const source = manuel ? 'manuel:' + manuel.join(',') : adresse;
    const dejaFait = ligne[col['Géoloc']] && notes[i][0] === source;
    if (adresse || manuel) {
      if (opt.forcer || !dejaFait) aFaire.push({ i, adresse, manuel, source });
    }
  });

  // 2) Géocode (par paquets parallèles) dans la limite autorisée.
  const lot = aFaire.slice(0, opt.max);
  const resultats = geocoderLot_(lot.filter(x => !x.manuel).map(x => x.adresse));
  let k = 0;
  lot.forEach(x => {
    let geo;
    if (x.manuel) {
      geo = { lat: x.manuel[0], lon: x.manuel[1], type: 'manuel', score: 1, label: 'Position saisie à la main', commune: aff[x.i][col.Commune] || '' };
    } else {
      geo = resultats[k++];
    }
    const g = geo || { lat: '', lon: '', type: 'introuvable', score: 0, label: '', commune: '' };
    const ligneGeo = [g.commune, g.lat, g.lon, libelle_(g), g.label];
    sh.getRange(x.i + 2, col.Commune + 1, 1, 5).setValues([ligneGeo]);
    sh.getRange(x.i + 2, col['Géoloc'] + 1).setNote(x.source);
    ligneGeo.forEach((v, j) => { aff[x.i][col.Commune + j] = String(v); val[x.i][col.Commune + j] = v; });
    res.nouveaux++;
  });

  // 3) Construit la liste pour la carte.
  aff.forEach((ligne, i) => {
    const nom = ligne[col.nom] || '';
    const adresse = ligne[col.adresse] || '';
    if (!nom && !adresse) return;
    const o = { ligne: i + 2 };
    CONFIG.CHAMPS_PUBLICS.forEach(c => { if (col[c] !== undefined) o[c] = ligne[col[c]]; });
    const lat = parseFloat(String(val[i][col.Latitude]).replace(',', '.'));
    const lon = parseFloat(String(val[i][col.Longitude]).replace(',', '.'));
    o.lat = isFinite(lat) ? lat : null;
    o.lon = isFinite(lon) ? lon : null;
    o.commune = ligne[col.Commune] || '';
    o.geoloc = ligne[col['Géoloc']] || '';
    o.trouve = ligne[col['Adresse trouvée']] || '';
    if (/🟡|🟠|🔴|❌/.test(o.geoloc)) res.aVerifier++;
    res.total++;
    res.lignes.push(o);
  });
  return res;
}

function parseLatLon_(s) {
  const m = String(s || '').match(/(-?\d{1,2}[.,]\d+)\s*[,;\s]\s*(-?\d{1,3}[.,]\d+)/);
  if (!m) return null;
  const lat = parseFloat(m[1].replace(',', '.')), lon = parseFloat(m[2].replace(',', '.'));
  return (isFinite(lat) && isFinite(lon)) ? [lat, lon] : null;
}

function libelle_(g) {
  if (g.type === 'manuel') return '📍 Manuelle';
  if (g.type === 'introuvable') return '❌ Introuvable';
  if (g.type === 'housenumber') return g.score >= 0.7 ? '✅ N° exact' : '🟡 N° à vérifier';
  if (g.type === 'street') return '🟡 Rue (sans n°)';
  if (g.type === 'locality') return '🟠 Lieu-dit';
  return '🔴 Commune seulement';
}

/** Géocode une liste d'adresses via la Géoplateforme IGN (filtre code postal, puis sans). */
function geocoderLot_(adresses) {
  const out = new Array(adresses.length).fill(null);
  const base = 'https://data.geopf.fr/geocodage/search?index=address&limit=1&q=';
  const passe = (idx, avecCP) => {
    for (let s = 0; s < idx.length; s += 10) {
      const paquet = idx.slice(s, s + 10);
      const reqs = paquet.map(i => {
        const cp = (adresses[i].match(/\b(\d{5})\b/) || [])[1];
        return { url: base + encodeURIComponent(adresses[i]) + (avecCP && cp ? '&postcode=' + cp : ''), muteHttpExceptions: true };
      });
      let reps = [];
      try { reps = UrlFetchApp.fetchAll(reqs); } catch (err) { console.warn(err); }
      reps.forEach((r, j) => {
        try {
          if (r.getResponseCode() !== 200) return;
          const f = (JSON.parse(r.getContentText()).features || [])[0];
          if (!f) return;
          const p = f.properties;
          out[paquet[j]] = {
            lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0],
            type: p.type, score: Math.round((p.score || 0) * 100) / 100,
            label: p.label || '', commune: p.city || '',
          };
        } catch (err) { console.warn(err); }
      });
      if (s + 10 < idx.length) Utilities.sleep(250);
    }
  };
  const tous = adresses.map((_, i) => i).filter(i => adresses[i]);
  passe(tous, true);
  passe(tous.filter(i => !out[i]), false);
  return out;
}
