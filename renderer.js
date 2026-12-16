
  const initialTracks = [
    {
      id: 'billie-jean',
      title: 'Billie Jean',
      artist: 'Michael Jackson',
      album: 'Thriller',
      duration: '4:54',
      keywords: ['billie', 'jean', 'michael', 'jackson'],
      gradient: 'linear-gradient(135deg, #10b981, #065f46)',
      audioUrl: null,
      fileName: 'Billie Jean.mp3'
    },
    {
      id: 'fireball',
      title: 'Fireball',
      artist: 'Pitbull feat. John Ryan',
      album: 'Globalization',
      duration: '3:56',
      keywords: ['fireball', 'pitbull', 'john', 'ryan'],
      gradient: 'linear-gradient(135deg, #8b5cf6, #ec4899)',
      audioUrl: null,
      fileName: 'Fireball.mp3'
    },
    {
      id: 'stop-the-wedding',
      title: 'Stop the Wedding',
      artist: 'WAVE Original Selection',
      album: 'Single Release',
      duration: '3:24',
      keywords: ['stop', 'wedding'],
      gradient: 'linear-gradient(135deg, #1db954, #8b5cf6)',
      audioUrl: null,
      fileName: 'Stop the Wedding.mp3'
    }
  ];

  let tracks = [...initialTracks];

  // Desktop/offline support: keep imported audio files in IndexedDB across app restarts.
  const WAVE_AUDIO_DB = 'wave-local-audio-v1';
  function openWaveAudioDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(WAVE_AUDIO_DB, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio', { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function persistLocalAudio(track, file) {
    try {
      const db = await openWaveAudioDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction('audio', 'readwrite');
        tx.objectStore('audio').put({
          id: track.id, blob: file,
          meta: { id: track.id, title: track.title, artist: track.artist, album: track.album,
            duration: track.duration, keywords: track.keywords || [], gradient: track.gradient,
            artwork: track.artwork || '', fileHash: track.fileHash || '', fileName: file.name || track.fileName || 'audio', localFile: true }
        });
        tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch (err) { console.warn('WAVE: Audiodatei konnte nicht dauerhaft gespeichert werden.', err); }
  }
  async function restoreLocalAudio() {
    try {
      const db = await openWaveAudioDB();
      const records = await new Promise((resolve, reject) => {
        const tx = db.transaction('audio', 'readonly');
        const req = tx.objectStore('audio').getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
      db.close();
      for (const record of records) {
        let track = tracks.find(t => t.id === record.id);
        if (!track && record.meta) { track = { ...record.meta, audioUrl: null }; tracks.push(track); }
        if (track && record.blob) {
          track.artwork = track.artwork || record.meta?.artwork || '';
          track.fileHash = track.fileHash || record.meta?.fileHash || '';
          if (track.audioUrl && track.audioUrl.startsWith('blob:')) URL.revokeObjectURL(track.audioUrl);
          track.audioUrl = URL.createObjectURL(record.blob);
          track.localFile = true;
          track.fileName = record.meta?.fileName || track.fileName;
          if (wavePrefs.readId3Tags && record.blob && (track.artist === 'Unbekannter Künstler' || !track.album || track.album === 'Lokale Musik')) {
            const tags = await readMp3Id3Metadata(record.blob);
            const nextTitle = tags.title || track.title;
            const nextArtist = tags.artist || track.artist;
            if (nextTitle !== track.title || nextArtist !== track.artist) syncWrappedTrackIdentity(track,{title:nextTitle,artist:nextArtist},track.fileName);
            track.title = nextTitle; track.artist = nextArtist; track.album = tags.album || track.album || 'Lokale Musik';
            track.keywords = [track.title.toLowerCase(),track.artist.toLowerCase()];
            try { await saveTrackMetadata(track); } catch (_) {}
          }
        }
      }
      if (records.length) { renderAll(); showToast(`${records.length} lokal gespeicherte Audiodatei(en) wiederhergestellt.`); }
    } catch (err) { console.warn('WAVE: Lokale Musik konnte nicht wiederhergestellt werden.', err); }
  }


  // WAVE Artwork: Covers are cached by title/artist and stored in the existing audio DB metadata.
  const artworkCache = (() => {
    try { return JSON.parse(localStorage.getItem('wave_artwork_cache') || '{}'); }
    catch (_) { return {}; }
  })();
  function artworkKey(track) {
    return `${String(track.title||'').toLowerCase().trim()}|${String(track.artist||'').toLowerCase().trim()}`;
  }
  function artworkFallbackMarkup() {
    return '<span class="wave-cover-fallback" aria-hidden="true"><svg width="56" height="56" viewBox="0 0 24 24" fill="rgba(255,255,255,0.9)"><path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/></svg></span>';
  }
  function artworkMarkup(track, extraClass='') {
    if (track && track.artwork) {
      const safeSrc = String(track.artwork).replace(/&/g,'&amp;').replace(/"/g,'&quot;');
      return `${artworkFallbackMarkup()}<img class="wave-cover-image ${extraClass}" src="${safeSrc}" alt="Cover: ${escapeWrappedText(track.title||'Song')}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none';this.previousElementSibling.classList.add('visible')">`;
    }
    return artworkFallbackMarkup().replace('wave-cover-fallback','wave-cover-fallback visible');
  }
  async function saveTrackArtwork(track) {
    try {
      const db = await openWaveAudioDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction('audio', 'readwrite');
        const store = tx.objectStore('audio');
        const req = store.get(track.id);
        req.onsuccess = () => {
          const record = req.result;
          if (record) {
            record.meta = { ...(record.meta || {}), artwork: track.artwork || '' };
            store.put(record);
          }
        };
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error || new Error('Cover konnte nicht gespeichert werden.'));
        tx.onabort = () => reject(tx.error || new Error('Cover-Speicherung abgebrochen.'));
      });
      db.close();
    } catch (error) {
      console.warn('WAVE: Cover-Metadaten konnten nicht gespeichert werden.', error);
    }
  }
  async function fetchTrackArtwork(track) {
    if (!wavePrefs.autoArtwork || !track || track.artwork || track._artworkLoading) return !!(track && track.artwork);
    const key = 'v2|' + artworkKey(track);
    if (artworkCache[key]) {
      track.artwork = artworkCache[key];
      await saveTrackArtwork(track);
      applyWavePrefs();
  renderAll();
      return true;
    }
    if (!track.title || !track.artist || track.artist === 'Unbekannter Künstler') return false;
    track._artworkLoading = true;
    try {
      const norm = value => String(value||'').toLowerCase().normalize('NFD')
        .replace(/[\u0300-\u036f]/g,'').replace(/&/g,' and ')
        .replace(/\b(feat|featuring|ft|with)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim();
      const wantedTitle = norm(track.title);
      const wantedArtist = norm(track.artist);
      const titleTokens = wantedTitle.split(' ').filter(Boolean);
      const artistTokens = wantedArtist.split(' ').filter(Boolean);
      const queries = [...new Set([`${track.title} ${track.artist}`, `${track.artist} ${track.title}`, track.title])];
      let candidates = [];
      for (const query of queries) {
        const response = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=25&country=de`);
        if (!response.ok) continue;
        const data = await response.json();
        candidates = candidates.concat(data.results || []);
        if (candidates.length >= 25) break;
      }
      const similarity = (a,b) => {
        if (!a || !b) return 0;
        if (a === b) return 1;
        if (a.includes(b) || b.includes(a)) return 0.88;
        const aa = new Set(a.split(' ')), bb = new Set(b.split(' '));
        const overlap = [...aa].filter(x=>bb.has(x)).length;
        return overlap / Math.max(aa.size,bb.size,1);
      };
      const unique = [...new Map(candidates.filter(x=>x.trackId && x.artworkUrl100).map(x=>[x.trackId,x])).values()];
      const ranked = unique.map(item => {
        const titleScore = similarity(norm(item.trackName), wantedTitle);
        const artistScore = similarity(norm(item.artistName), wantedArtist);
        return {item, score:titleScore*0.72+artistScore*0.28, titleScore, artistScore};
      }).sort((a,b)=>b.score-a.score);
      const best = ranked[0];
      // Require a close title match; avoids assigning a random cover to songs with common names.
      if (!best || best.titleScore < 0.72 || best.score < 0.68) return false;
      track.artwork = best.item.artworkUrl100.replace(/100x100bb/g,'600x600bb').replace(/100x100/g,'600x600');
      artworkCache[key] = track.artwork;
      try { localStorage.setItem('wave_artwork_cache', JSON.stringify(artworkCache)); } catch (_) {}
      await saveTrackArtwork(track);
      renderAll();
      return true;
    } catch (error) {
      console.warn('WAVE: Cover konnte nicht geladen werden (offline oder nicht gefunden).', error);
      return false;
    } finally {
      track._artworkLoading = false;
    }
  }

  const wavePrefs = (() => {
    try { return { language: 'de', accent: '#1db954', theme: 'dark', autoMetadata: true, autoArtwork: true, readId3Tags: true, confirmDelete: true, compactCards: false, reduceMotion: false, glow: true, showFileNames: false, playerBlur: true, fontSize: 'normal', recognitionRegion: 'de', ...JSON.parse(localStorage.getItem('wave_preferences') || '{}') }; }
    catch (_) { return { language: 'de', accent: '#1db954', theme: 'dark', autoMetadata: true, autoArtwork: true, readId3Tags: true, confirmDelete: true, compactCards: false, reduceMotion: false, glow: true, showFileNames: false, playerBlur: true, fontSize: 'normal', recognitionRegion: 'de' }; }
  })();
  const waveText = {
    de: {menu:'Menü',discover:'Entdecken',collection:'Deine Musik',more:'Mehr',home:'Startseite',search:'Suche',freeMusic:'Kostenlose Musik',dj:'DJ-Studio',library:'Bibliothek',favorites:'Favoriten',queue:'Warteschlange',history:'Zuletzt gehört',wrapped:'WAVE Wrapped',settings:'Einstellungen',settingsTitle:'Einstellungen',settingsSubtitle:'Passe WAVE an deinen Geschmack an.',language:'Sprache',languageHelp:'Wähle die Sprache der Oberfläche.',german:'Deutsch',english:'Englisch',appearance:'Darstellung',accent:'Akzentfarbe',theme:'Design',dark:'Dunkel',amoled:'AMOLED Schwarz',saved:'Einstellungen gespeichert.',homeSongs:'Deine Songs',allTracks:'Alle Titel'},
    en: {menu:'Menu',discover:'Explore',collection:'Your music',more:'More',home:'Home',search:'Search',freeMusic:'Free music',dj:'DJ studio',library:'Library',favorites:'Favorites',queue:'Queue',history:'Recently played',wrapped:'WAVE Wrapped',settings:'Settings',settingsTitle:'Settings',settingsSubtitle:'Make WAVE feel like yours.',language:'Language',languageHelp:'Choose the interface language.',german:'German',english:'English',appearance:'Appearance',accent:'Accent color',theme:'Theme',dark:'Dark',amoled:'AMOLED Black',saved:'Settings saved.',homeSongs:'Your songs',allTracks:'All tracks'}
  };
  function wt(key) { return (waveText[wavePrefs.language] || waveText.de)[key] || key; }
  function applyWavePrefs() {
    const root=document.documentElement;
    root.style.setProperty('--green',wavePrefs.accent||'#1db954');
    root.style.setProperty('--green-glow',(wavePrefs.accent||'#1db954')+'59');
    const amoled=wavePrefs.theme==='amoled';
    document.body.classList.toggle('wave-compact-cards',!!wavePrefs.compactCards);
    document.body.classList.toggle('wave-reduce-motion',!!wavePrefs.reduceMotion);
    document.body.classList.toggle('wave-no-glow',!wavePrefs.glow);
    document.body.classList.toggle('wave-no-blur',!wavePrefs.playerBlur);
    document.body.classList.toggle('wave-show-filenames',!!wavePrefs.showFileNames);
    document.documentElement.dataset.waveFont=wavePrefs.fontSize||'normal';
    root.style.setProperty('--bg-main',amoled?'#000000':'#09090b');
    root.style.setProperty('--bg-sidebar',amoled?'#000000':'#040406');
    root.style.setProperty('--bg-card',amoled?'#090909':'#121216');
    root.style.setProperty('--bg-card-hover',amoled?'#151515':'#1c1c22');
    root.style.setProperty('--bg-player',amoled?'rgba(0,0,0,.96)':'rgba(14,14,18,.92)');
    document.documentElement.lang=wavePrefs.language==='en'?'en':'de';
    document.querySelectorAll('.nav-btn[data-view]').forEach(button=>{const span=button.querySelector('span');if(span)span.textContent=wt(button.dataset.view);});
    document.querySelectorAll('.nav-label[data-i18n]').forEach(label=>{label.textContent=wt(label.dataset.i18n);});
  }
  function setWavePreference(key,value) { wavePrefs[key]=value; localStorage.setItem('wave_preferences',JSON.stringify(wavePrefs)); applyWavePrefs(); if(currentView==='settings')renderView(); showToast(wt('saved')); }
  async function saveTrackMetadata(track) {
    const db=await openWaveAudioDB();
    await new Promise((resolve,reject)=>{const tx=db.transaction('audio','readwrite');const store=tx.objectStore('audio');const req=store.get(track.id);req.onsuccess=()=>{if(req.result){req.result.meta={...(req.result.meta||{}),title:track.title,artist:track.artist,album:track.album,duration:track.duration,keywords:track.keywords||[],artwork:track.artwork||'',fileName:track.fileName||'',fileHash:track.fileHash||'',localFile:true};store.put(req.result);}};tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>{db.close();reject(tx.error);};});
  }
  async function editTrackInfo(id) {
    const track=tracks.find(t=>t.id===id);if(!track)return;
    const title=prompt('Songtitel bearbeiten:',track.title||'');if(title===null)return;
    const artist=prompt('Künstler bearbeiten:',track.artist||'');if(artist===null)return;
    const album=prompt('Album bearbeiten:',track.album||'');if(album===null)return;
    if(!title.trim()||!artist.trim()){showToast('Titel und Künstler dürfen nicht leer sein.');return;}
    const oldKey=artworkKey(track),oldLyrics=getTrackLyrics(track);
    const changed=track.title!==title.trim()||track.artist!==artist.trim();
    if(changed)syncWrappedTrackIdentity(track,{title:title.trim(),artist:artist.trim()},track.fileName);
    track.title=title.trim();track.artist=artist.trim();track.album=album.trim()||'Unbekanntes Album';
    track.keywords=[track.title.toLowerCase(),track.artist.toLowerCase()];
    if(changed){track.artwork='';delete artworkCache['v2|'+oldKey];if(oldLyrics.length){lyricsByTrack[getLyricsKey(track)]=oldLyrics;saveLyricsStore();}}
    try{await saveTrackMetadata(track);}catch(e){console.warn('WAVE metadata save',e);}
    if(wavePrefs.autoArtwork&&!track.artwork)fetchTrackArtwork(track);
    renderAll();showToast('Songinformationen gespeichert.');
  }
  async function deleteTrack(id) {
    const track=tracks.find(t=>t.id===id);if(!track)return;
    if(wavePrefs.confirmDelete&&!confirm('„'+track.title+'“ wirklich aus deiner WAVE-Bibliothek löschen?\n\nDie lokal gespeicherte Audiodatei wird ebenfalls entfernt. Deine allgemeinen Wrapped-Gesamtstatistiken bleiben erhalten.'))return;
    const index=tracks.indexOf(track);
    if(index===currentTrackIndex){audio.pause();audio.removeAttribute('src');audio.load();isPlaying=false;currentPlaySession=null;}
    if(track.audioUrl&&track.audioUrl.startsWith('blob:'))URL.revokeObjectURL(track.audioUrl);
    tracks.splice(index,1);
    if(currentTrackIndex>index)currentTrackIndex--;else if(currentTrackIndex>=tracks.length)currentTrackIndex=Math.max(0,tracks.length-1);
    favorites=favorites.filter(x=>x!==id);localStorage.setItem('wave_favorites',JSON.stringify(favorites));
    playlists.forEach(pl=>pl.trackIds=pl.trackIds.filter(x=>x!==id));localStorage.setItem('wave_playlists',JSON.stringify(playlists));
    playQueue=playQueue.filter(x=>x!==id);persistPlayQueue();
    playHistory=playHistory.filter(x=>x.id!==id);localStorage.setItem('wave_play_history',JSON.stringify(playHistory));
    delete lyricsByTrack[id];delete lyricsByTrack[getLyricsKey(track)];saveLyricsStore();
    try{const db=await openWaveAudioDB();await new Promise((resolve,reject)=>{const tx=db.transaction('audio','readwrite');tx.objectStore('audio').delete(id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});db.close();}catch(e){console.warn('WAVE delete audio record',e);}
    renderAll();showToast('Song aus deiner Bibliothek gelöscht.');
  }
  async function recognizeLibraryMetadata() {
    if(!navigator.onLine){showToast('Für die Musikerkennung wird eine Internetverbindung benötigt.');return;}
    const button=document.getElementById('recognizeAllBtn');if(button){button.disabled=true;button.textContent='Suche läuft…';}
    let found=0,checked=0;
    try{for(const track of tracks){if(!track.title)continue;checked++;if(await enrichTrackMetadata(track,{force:true}))found++;}}
    finally{if(button){button.disabled=false;button.textContent='♫ Bibliothek jetzt erkennen';}}
    renderAll();showToast('Musikerkennung fertig: '+found+' von '+checked+' Songs ergänzt.');
  }
  function renderSettingsView(container) {
    const toggle=(key,title,desc)=>'<label class="wave-setting-toggle"><span><b>'+title+'</b><small>'+desc+'</small></span><input type="checkbox" '+(wavePrefs[key]?'checked':'')+' onchange="setWavePreference(\''+key+'\',this.checked)"><i></i></label>';
    const colorChoices=['#1db954','#8b5cf6','#3b82f6','#f97316','#ec4899','#06b6d4','#eab308','#f43f5e','#14b8a6','#a855f7','#ef4444','#f8fafc','#64748b','#d946ef','#84cc16','#0ea5e9'];
    container.innerHTML='<section class="wave-settings-page"><div class="wave-settings-hero"><div><span class="wave-v3-tag">WAVE CONTROL CENTER</span><h2>Dein WAVE. Deine Regeln.</h2><p>Verwalte deine Musik, passe das Design an und steuere, wie WAVE deine Songs erkennt.</p></div><div class="wave-settings-orb">♫</div></div>'+
    '<div class="wave-settings-grid">'+
    '<article class="wave-settings-card"><div class="wave-settings-card-head"><span class="wave-settings-icon">✦</span><div><h3>Design & Farben</h3><p>Mach WAVE zu deinem Player</p></div></div>'+
    '<label class="wave-setting-field"><span>Farbschema</span><select onchange="setWavePreference(\'theme\',this.value)"><option value="dark" '+(wavePrefs.theme==='dark'?'selected':'')+'>WAVE Dark</option><option value="amoled" '+(wavePrefs.theme==='amoled'?'selected':'')+'>AMOLED Black</option></select></label>'+
    '<div class="wave-setting-field"><span>Akzentfarben</span><div class="wave-color-swatches">'+colorChoices.map(c=>'<button class="wave-color-swatch '+(wavePrefs.accent===c?'selected':'')+'" style="--swatch:'+c+'" aria-label="Farbe '+c+'" onclick="setWavePreference(\'accent\',\''+c+'\')"></button>').join('')+'<input type="color" value="'+wavePrefs.accent+'" aria-label="Eigene Farbe" onchange="setWavePreference(\'accent\',this.value)"></div></div>'+
    '<label class="wave-setting-field"><span>Schriftgröße</span><select onchange="setWavePreference(\'fontSize\',this.value)"><option value="small" '+(wavePrefs.fontSize==='small'?'selected':'')+'>Klein</option><option value="normal" '+(wavePrefs.fontSize==='normal'?'selected':'')+'>Normal</option><option value="large" '+(wavePrefs.fontSize==='large'?'selected':'')+'>Groß</option></select></label>'+
    toggle('glow','Glow-Effekte','Leuchtende Akzente und Schatten')+toggle('playerBlur','Player-Glas-Effekt','Transparenz und Hintergrundunschärfe')+toggle('compactCards','Kompakte Song-Karten','Mehr Songs auf einmal anzeigen')+toggle('reduceMotion','Animationen reduzieren','Weniger Bewegung und Übergänge')+'</article>'+
    '<article class="wave-settings-card"><div class="wave-settings-card-head"><span class="wave-settings-icon">♫</span><div><h3>Musikbibliothek</h3><p>Songverwaltung und Erkennung</p></div></div>'+
    toggle('readId3Tags','MP3-Tags zuerst lesen','Liest Titel, Künstler und Album direkt aus den ID3-Informationen deiner MP3s – auch offline.')+toggle('autoMetadata','Intelligente Musikerkennung','Sucht Titel, Künstler und Album online im Musikkatalog.')+toggle('autoArtwork','Cover automatisch suchen','Lädt passende Cover, wenn sie gefunden werden.')+toggle('confirmDelete','Vor dem Löschen nachfragen','Schützt vor versehentlichem Entfernen.')+toggle('showFileNames','Dateinamen anzeigen','Zeigt zusätzlich den lokalen Dateinamen in der Songliste.')+
    '<label class="wave-setting-field"><span>Musik-Katalog Region</span><select onchange="setWavePreference(\'recognitionRegion\',this.value)"><option value="de" '+(wavePrefs.recognitionRegion==='de'?'selected':'')+'>Deutschland</option><option value="us" '+(wavePrefs.recognitionRegion==='us'?'selected':'')+'>USA</option><option value="gb" '+(wavePrefs.recognitionRegion==='gb'?'selected':'')+'>Großbritannien</option><option value="fr" '+(wavePrefs.recognitionRegion==='fr'?'selected':'')+'>Frankreich</option></select></label>'+
    '<button class="btn-primary wave-settings-backup" id="recognizeAllBtn" onclick="recognizeLibraryMetadata()">♫ Bibliothek jetzt erkennen</button><div class="wave-settings-note">Suchbegriffe aus deinen Songinformationen werden an den gewählten Musikkatalog gesendet. Audiodateien selbst werden nicht hochgeladen. Treffer werden nur bei ausreichender Übereinstimmung übernommen.</div></article>'+
    '<article class="wave-settings-card"><div class="wave-settings-card-head"><span class="wave-settings-icon">◉</span><div><h3>Wiedergabe</h3><p>Player und Bedienung</p></div></div>'+
    '<div class="wave-settings-stat"><span>Gespeicherte Songs</span><b>'+tracks.length+'</b></div><div class="wave-settings-stat"><span>Favoriten</span><b>'+favorites.length+'</b></div><div class="wave-settings-stat"><span>Aktuelle Lautstärke</span><b>'+Math.round(audio.volume*100)+'%</b></div>'+
    '<div class="wave-settings-note">Tastenkürzel: <b>Space</b> Wiedergabe/Pause · <b>Ctrl + O</b> Import · <b>Ctrl + K</b> Suche · <b>F11</b> Vollbild · Pfeiltasten zum Wechseln.</div></article>'+
    '<article class="wave-settings-card"><div class="wave-settings-card-head"><span class="wave-settings-icon">⬇</span><div><h3>Backup & Daten</h3><p>Deine Sammlung absichern</p></div></div>'+
    '<button class="btn-secondary wave-settings-backup" onclick="exportWaveBackup()">↧ WAVE-Backup exportieren</button><button class="btn-secondary wave-settings-backup" onclick="openBackupPicker()">↥ Backup importieren</button>'+
    '<div class="wave-settings-note">Backups enthalten Bibliotheksinfos, Favoriten, Playlists, Wrapped und Lyrics. Die Audiodateien selbst bleiben lokal.</div></article>'+
    '</div><div class="wave-settings-footer">WAVE MUSIC PLAYER · CONTROL CENTER · Einstellungen werden auf diesem Gerät gespeichert.</div></section>';
  }
  let currentTrackIndex = 0;
  let isPlaying = false;
  let isShuffle = false;
  let repeatMode = Math.max(0, Math.min(2, Number(localStorage.getItem('wave_repeat_mode') || 0)));
  let isRepeat = repeatMode === 2;
  let currentView = 'home';
  let activePlaylistId = null;
  let searchQuery = '';
  let sortMode = 'default';
  let trackToAddToPlaylist = null;
  let playQueue = [];
  try { const savedQueue = JSON.parse(localStorage.getItem('wave_play_queue') || '[]'); playQueue = Array.isArray(savedQueue) ? savedQueue.filter(id => typeof id === 'string') : []; } catch (_) { playQueue = []; }
  function persistPlayQueue() { try { localStorage.setItem('wave_play_queue', JSON.stringify(playQueue)); } catch (_) { showToast('Warteschlange konnte nicht gespeichert werden.'); } }
  let playHistory = JSON.parse(localStorage.getItem('wave_play_history') || '[]');
  playHistory = Array.isArray(playHistory) ? playHistory : [];

  let favorites = JSON.parse(localStorage.getItem('wave_favorites') || '[]');
  let playlists = JSON.parse(localStorage.getItem('wave_playlists') || '[{"id":"pl-1","name":"Meine Favoriten-Mix","trackIds":[]}]');

  // Wrapped-Statistiken bleiben lokal erhalten – inklusive Hörzeit pro Song.
  let wrappedStats = JSON.parse(localStorage.getItem('wave_wrapped_stats') || '{"plays":{},"trackSeconds":{},"seconds":0,"lastPlayed":null}');
  wrappedStats.plays ||= {};
  wrappedStats.trackSeconds ||= {};
  wrappedStats.hours = Array.isArray(wrappedStats.hours) && wrappedStats.hours.length === 24 ? wrappedStats.hours : Array(24).fill(0);
  wrappedStats.weekdays = Array.isArray(wrappedStats.weekdays) && wrappedStats.weekdays.length === 7 ? wrappedStats.weekdays : Array(7).fill(0);
  wrappedStats.days ||= {};
  wrappedStats.meta ||= {};
  wrappedStats.skips ||= 0;
  wrappedStats.longestSession ||= 0;
  let sessionSeconds = 0, lastActiveAt = Date.now();
  function wrappedDayKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  let currentPlaySession = null;
  let lastStatsTick = Date.now();

  function wrappedTrackKey(track) {
    const clean = value => String(value || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    return 'track:' + [clean(track?.title), clean(track?.artist), clean(track?.fileName || '')].join('|');
  }
  function trackPlayCount(track) {
    return Number(wrappedStats.plays[wrappedTrackKey(track)] ?? wrappedStats.plays[track.id] ?? 0);
  }
  function trackListenSeconds(track) {
    return Number(wrappedStats.trackSeconds[wrappedTrackKey(track)] || 0);
  }
  function formatListenTime(seconds) {
    const s = Math.max(0, Math.floor(seconds || 0));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60), rest = m % 60;
    return rest ? `${h}h ${rest}m` : `${h}h`;
  }

  const audio = new Audio();
  audio.crossOrigin = 'anonymous';
  const savedKaraokeSpeed = Math.max(0.75, Math.min(1.25, Number(localStorage.getItem('wave_karaoke_speed') || 1)));
  audio.playbackRate = savedKaraokeSpeed;
  if ('preservesPitch' in audio) audio.preservesPitch = true;
  if ('webkitPreservesPitch' in audio) audio.webkitPreservesPitch = true;
  audio.volume = Number(localStorage.getItem('wave_volume') ?? 0.85);
  let vocalAudioContext = null, vocalSourceNode = null, vocalDryGain = null, vocalWetGain = null;
  let loudnessGainNode = null, loudnessAnalyser = null, loudnessCompressor = null, loudnessRaf = 0;
  let vocalReductionValue = Math.max(0, Math.min(1, Number(localStorage.getItem('wave_vocal_reduction') || 0)));
  function setKaraokeSpeed(value) {
    const speed = Math.max(0.75, Math.min(1.25, Number(value) || 1));
    audio.playbackRate = speed;
    if ('preservesPitch' in audio) audio.preservesPitch = true;
    if ('webkitPreservesPitch' in audio) audio.webkitPreservesPitch = true;
    localStorage.setItem('wave_karaoke_speed', String(speed));
    const label = document.getElementById('karaokeSpeedLabel');
    if (label) label.textContent = Math.round(speed * 100) + '%';
  }
  function ensureVocalProcessing() {
    if (vocalSourceNode) return true;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass || !audio.src) return false;
    try {
      vocalAudioContext = new AudioContextClass();
      vocalSourceNode = vocalAudioContext.createMediaElementSource(audio);
      const splitter = vocalAudioContext.createChannelSplitter(2);
      const merger = vocalAudioContext.createChannelMerger(2);
      vocalDryGain = vocalAudioContext.createGain();
      vocalWetGain = vocalAudioContext.createGain();
      vocalDryGain.gain.value = 1;
      vocalWetGain.gain.value = 0;
      const masterGain = vocalAudioContext.createGain();
      const leftGain = vocalAudioContext.createGain();
      const rightGain = vocalAudioContext.createGain();
      leftGain.gain.value = 0.5; rightGain.gain.value = -0.5;
      vocalSourceNode.connect(vocalDryGain); vocalDryGain.connect(masterGain);
      vocalSourceNode.connect(splitter);
      splitter.connect(leftGain, 0); splitter.connect(rightGain, 1);
      leftGain.connect(merger, 0, 0); leftGain.connect(merger, 0, 1);
      rightGain.connect(merger, 0, 0); rightGain.connect(merger, 0, 1);
      merger.connect(vocalWetGain); vocalWetGain.connect(masterGain);
      loudnessGainNode = vocalAudioContext.createGain();
      loudnessAnalyser = vocalAudioContext.createAnalyser();
      loudnessAnalyser.fftSize = 2048;
      loudnessCompressor = vocalAudioContext.createDynamicsCompressor();
      loudnessCompressor.threshold.value = -23;
      loudnessCompressor.knee.value = 20;
      loudnessCompressor.ratio.value = 4;
      loudnessCompressor.attack.value = 0.008;
      loudnessCompressor.release.value = 0.24;
      masterGain.connect(loudnessGainNode);
      loudnessGainNode.connect(loudnessAnalyser);
      loudnessAnalyser.connect(loudnessCompressor);
      loudnessCompressor.connect(vocalAudioContext.destination);
      return true;
    } catch (error) {
      console.warn('WAVE karaoke vocal processing unavailable', error);
      vocalSourceNode = null;
      return false;
    }
  }
  async function setVocalReduction(value) {
    vocalReductionValue = Math.max(0, Math.min(1, Number(value) || 0));
    localStorage.setItem('wave_vocal_reduction', String(vocalReductionValue));
    const label = document.getElementById('vocalReductionLabel');
    if (label) label.textContent = Math.round(vocalReductionValue * 100) + '%';
    if (vocalReductionValue <= 0) {
      if (vocalDryGain && vocalWetGain) {
        vocalDryGain.gain.setTargetAtTime(1, vocalAudioContext.currentTime, .04);
        vocalWetGain.gain.setTargetAtTime(0, vocalAudioContext.currentTime, .04);
      }
      return;
    }
    if (!ensureVocalProcessing()) {
      showToast('Stimmenreduzierung wird von diesem Gerät nicht unterstützt.');
      const control = document.getElementById('vocalReduction');
      if (control) control.value = '0';
      vocalReductionValue = 0; localStorage.setItem('wave_vocal_reduction', '0');
      if (label) label.textContent = '0%';
      return;
    }
    try { if (vocalAudioContext.state === 'suspended') await vocalAudioContext.resume(); } catch (_) {}
    vocalDryGain.gain.setTargetAtTime(1 - vocalReductionValue, vocalAudioContext.currentTime, .06);
    vocalWetGain.gain.setTargetAtTime(vocalReductionValue, vocalAudioContext.currentTime, .06);
  }
  function initKaraokeControls() {
    const speed = document.getElementById('karaokeSpeed');
    const voice = document.getElementById('vocalReduction');
    if (speed) speed.value = String(savedKaraokeSpeed);
    if (voice) voice.value = String(vocalReductionValue);
    setKaraokeSpeed(savedKaraokeSpeed);
    const label = document.getElementById('vocalReductionLabel');
    if (label) label.textContent = Math.round(vocalReductionValue * 100) + '%';
  }
  initKaraokeControls();
  audio.volume = Math.max(0,Math.min(1,audio.volume));
  const volumeControl=document.getElementById('volumeSlider'); if(volumeControl) volumeControl.value=audio.volume;

  // Synchronisierte Lyrics werden pro Song lokal im Browser gespeichert.
  let lyricsByTrack = {};
  try { lyricsByTrack = JSON.parse(localStorage.getItem('wave_lyrics_by_track') || '{}'); } catch (_) { lyricsByTrack = {}; }
  let activeLyricIndex = -1;
  let lyricsPanelOpen = false;

  function saveWrappedStats() {
    localStorage.setItem('wave_wrapped_stats', JSON.stringify(wrappedStats));
  }

  function recordPlay(track) {
    if (!track) return;
    const key = wrappedTrackKey(track);
    wrappedStats.plays[key] = (wrappedStats.plays[key] || wrappedStats.plays[track.id] || 0) + 1;
    wrappedStats.lastPlayed = new Date().toISOString();
    wrappedStats.meta[key] = {title: track.title, artist: track.artist, fileName: track.fileName || ''};
    currentPlaySession = key;
    playHistory = [{id:track.id,title:track.title,artist:track.artist,at:Date.now()}, ...playHistory.filter(x=>x.id!==track.id)].slice(0,40);
    localStorage.setItem('wave_play_history', JSON.stringify(playHistory));
    saveWrappedStats();
  }

  function accountListeningTime() {
    const now = Date.now();
    const elapsed = Math.max(0, Math.min((now - lastStatsTick) / 1000, 5));
    if (isPlaying && currentPlaySession) {
      wrappedStats.seconds += elapsed;
      const nowD = new Date();
      wrappedStats.hours[nowD.getHours()] += elapsed;
      wrappedStats.weekdays[nowD.getDay()] += elapsed;
      const dk = wrappedDayKey(nowD);
      wrappedStats.days[dk] = (wrappedStats.days[dk] || 0) + elapsed;
      if (now - lastActiveAt > 300000) sessionSeconds = 0;
      sessionSeconds += elapsed;
      lastActiveAt = now;
      if (sessionSeconds > (wrappedStats.longestSession || 0)) wrappedStats.longestSession = sessionSeconds;
      wrappedStats.trackSeconds[currentPlaySession] = (wrappedStats.trackSeconds[currentPlaySession] || 0) + elapsed;
      saveWrappedStats();
    }
    lastStatsTick = now;
  }
  setInterval(accountListeningTime, 1000);

  audio.addEventListener('timeupdate', () => {
    if (!audio.duration) return;
    const pct = (audio.currentTime / audio.duration) * 100;
    document.getElementById('progressFill').style.width = pct + '%';
    document.getElementById('currentTime').textContent = formatTime(audio.currentTime);
    document.getElementById('totalTime').textContent = formatTime(audio.duration);
    updateLiveLyrics();
  });

  audio.addEventListener('loadedmetadata', () => {
    const track = tracks[currentTrackIndex];
    if (track && Number.isFinite(audio.duration)) {
      track.duration = formatTime(audio.duration);
      renderView();
    }
  });

  audio.addEventListener('play', () => { isPlaying = true; lastStatsTick = Date.now(); updatePlayerUI(); });
  audio.addEventListener('pause', () => { accountListeningTime(); isPlaying = false; updatePlayerUI(); });

  audio.addEventListener('ended', () => {
    if (djModeEnabled && djTransitioning) return;
    if (repeatMode === 2) {
      audio.currentTime = 0;
      audio.play().catch(() => showToast('Song konnte nicht erneut gestartet werden.'));
    } else if (djModeEnabled || playQueue.length || repeatMode === 1 || isShuffle || currentTrackIndex < tracks.length - 1) {
      nextTrack();
    } else {
      isPlaying = false;
      updatePlayerUI();
      showToast('Wiedergabe beendet. Aktiviere „Wiederholen“, um weiterzuhören.');
    }
  });

  audio.addEventListener('error', () => {
    if (audio.error) showToast('Diese Audiodatei konnte nicht abgespielt werden. Bitte lade die MP3 erneut.');
  });

  // Öffnet den Dateidialog direkt aus dem Benutzer-Klick heraus.
  function openMp3Picker() {
    const picker = document.getElementById('mp3Input');
    if (!picker) return;
    try {
      if (typeof picker.showPicker === 'function') picker.showPicker();
      else picker.click();
    } catch (err) {
      picker.click();
    }
  }

  // MP3-Dateien werden als neue Songs importiert; vorhandene Titel werden bei Namensmatch verknüpft.
  const mp3Input = document.getElementById('mp3Input');
  const dropZone = document.getElementById('dropZone');
  mp3Input.addEventListener('change', (e) => {
    handleFiles(e.target.files);
    e.target.value = '';
  });

  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
  });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    handleFiles(e.dataTransfer.files);
  });

  const gradients = [
    'linear-gradient(135deg, #10b981, #065f46)',
    'linear-gradient(135deg, #8b5cf6, #ec4899)',
    'linear-gradient(135deg, #2563eb, #06b6d4)',
    'linear-gradient(135deg, #f97316, #eab308)',
    'linear-gradient(135deg, #db2777, #7c3aed)'
  ];

  function cleanFilePart(value) {
    return value.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
  }

  function getTrackInfoFromFilename(fileName) {
    let base = cleanFilePart(fileName).replace(/[_]+/g,' ').replace(/^\s*\d{1,3}[ ._-]+/,'').trim();
    const separators = [' - ', ' – ', ' — ', ' | ', ' _-_ '];
    for (const sep of separators) {
      if (base.includes(sep)) {
        const parts = base.split(sep).map(x=>x.trim()).filter(Boolean);
        if (parts.length >= 2) return { artist: parts.shift() || 'Unbekannter Künstler', title: parts.join(' - ') || base };
      }
    }
    return { title: base || 'Unbekannter Song', artist: 'Unbekannter Künstler' };
  }


  async function enrichTrackMetadata(track, options={}) {
    if(!track||(!wavePrefs.autoMetadata&&!options.force)||!navigator.onLine||track._metadataLookup)return false;
    const clean=v=>String(v||'').replace(/\.(mp3|wav|m4a|ogg|aac|flac)$/i,'').replace(/[_]+/g,' ').trim();
    const norm=v=>clean(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/&/g,' and ').replace(/\b(feat|featuring|ft|with)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim();
    const parsed=getTrackInfoFromFilename(track.fileName||'');
    const knownArtist=track.artist&&track.artist!=='Unbekannter Künstler'?track.artist:parsed.artist;
    const wantedTitle=parsed.artist!=='Unbekannter Künstler'&&track.artist==='Unbekannter Künstler'?parsed.title:track.title;
    const queries=[...new Set([(wantedTitle+' '+knownArtist),(track.title+' '+track.artist),track.title,(knownArtist+' '+wantedTitle)].map(x=>x.trim()).filter(x=>x.length>2))];
    track._metadataLookup=true;
    try{
      const candidates=new Map();
      for(const query of queries){
        const response=await fetch('https://itunes.apple.com/search?term='+encodeURIComponent(query)+'&entity=song&limit=35&country='+(wavePrefs.recognitionRegion||'de'));
        if(!response.ok)continue;
        const data=await response.json();
        for(const item of(data.results||[]))if(item.trackId)candidates.set(item.trackId,item);
      }
      const similarity=(left,right)=>{const x=norm(left),y=norm(right);if(!x||!y)return 0;if(x===y)return 1;if(x.includes(y)||y.includes(x))return .88;const xx=new Set(x.split(' ')),yy=new Set(y.split(' '));return [...xx].filter(t=>yy.has(t)).length/Math.max(xx.size,yy.size,1);};
      const ranked=[...candidates.values()].map(item=>{const titleScore=Math.max(similarity(item.trackName,track.title),similarity(item.trackName,wantedTitle));const artistScore=knownArtist&&knownArtist!=='Unbekannter Künstler'?similarity(item.artistName,knownArtist):.45;const albumScore=similarity(item.collectionName,track.album);return {...item,_titleScore:titleScore,_artistScore:artistScore,_score:titleScore*.66+artistScore*.29+albumScore*.05};}).sort((x,y)=>y._score-x._score);
      const best=ranked[0],known=knownArtist&&knownArtist!=='Unbekannter Künstler';
      if(!best||best._titleScore<(known?.62:.70)||best._score<(known?.64:.70))return false;
      if(track.artist!=='Unbekannter Künstler'&&best._artistScore<.55)return false;
      const oldKey=artworkKey(track),nextTitle=best.trackName||track.title,nextArtist=best.artistName||track.artist;
      if(nextTitle!==track.title||nextArtist!==track.artist)syncWrappedTrackIdentity(track,{title:nextTitle,artist:nextArtist},track.fileName);
      track.title=nextTitle;track.artist=nextArtist;track.album=best.collectionName||track.album||'Unbekanntes Album';
      track.keywords=[track.title.toLowerCase(),track.artist.toLowerCase()];
      if(best.artworkUrl100&&(!track.artwork||options.force))track.artwork=best.artworkUrl100.replace(/100x100bb/g,'600x600bb').replace(/100x100/g,'600x600');
      if(oldKey!==artworkKey(track))delete artworkCache['v2|'+oldKey];
      if(track.artwork){artworkCache['v2|'+artworkKey(track)]=track.artwork;try{localStorage.setItem('wave_artwork_cache',JSON.stringify(artworkCache));}catch(_){}}
      await saveTrackMetadata(track);renderAll();return true;
    }catch(error){console.warn('WAVE: Online-Musikerkennung fehlgeschlagen.',error);return false;}
    finally{track._metadataLookup=false;}
  }
  async function getFileFingerprint(file) {
    try {
      if (window.crypto?.subtle && file.arrayBuffer) {
        const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
        return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('');
      }
    } catch (_) {}
    // Fallback still detects a rename when size and modification time remain unchanged.
    return `fallback:${file.size}:${file.lastModified}`;
  }
  function syncWrappedTrackIdentity(track, nextInfo, nextFileName) {
    const oldKey = wrappedTrackKey(track);
    const oldId = track.id;
    track.title = nextInfo.title || track.title;
    track.artist = nextInfo.artist || track.artist;
    track.fileName = nextFileName || track.fileName;
    const newKey = wrappedTrackKey(track);
    if (oldKey !== newKey) {
      const oldPlays = Number(wrappedStats.plays[oldKey] ?? wrappedStats.plays[oldId] ?? 0);
      const oldSeconds = Number(wrappedStats.trackSeconds[oldKey] || 0);
      wrappedStats.plays[newKey] = Number(wrappedStats.plays[newKey] || 0) + oldPlays;
      wrappedStats.trackSeconds[newKey] = Number(wrappedStats.trackSeconds[newKey] || 0) + oldSeconds;
      if (wrappedStats.meta[oldKey]) delete wrappedStats.meta[oldKey];
      delete wrappedStats.plays[oldKey];
      delete wrappedStats.trackSeconds[oldKey];
    }
    wrappedStats.meta[newKey] = { title: track.title, artist: track.artist, fileName: track.fileName || '' };
    saveWrappedStats();
  }

  async function readMp3Id3Metadata(file) {
    const result={title:'',artist:'',album:''};
    if(!file||!file.slice||file.size<10)return result;
    const decodeText=(bytes,encoding)=>{
      let data=bytes;
      while(data.length&&data[data.length-1]===0)data=data.slice(0,-1);
      try{
        if(encoding===1){if(data[0]===0xff&&data[1]===0xfe)return new TextDecoder('utf-16le').decode(data.slice(2)).trim();if(data[0]===0xfe&&data[1]===0xff)return new TextDecoder('utf-16be').decode(data.slice(2)).trim();return new TextDecoder('utf-16').decode(data).trim();}
        if(encoding===2)return new TextDecoder('utf-16be').decode(data).trim();
        if(encoding===3)return new TextDecoder('utf-8').decode(data).trim();
        return new TextDecoder('windows-1252').decode(data).trim();
      }catch(_){return '';}
    };
    try{
      const head=new Uint8Array(await file.slice(0,10).arrayBuffer());
      if(head[0]===0x49&&head[1]===0x44&&head[2]===0x33){
        const version=head[3],tagSize=(head[6]<<21)|(head[7]<<14)|(head[8]<<7)|head[9];
        const maxSize=Math.min(Math.max(0,tagSize),4*1024*1024);
        const bytes=new Uint8Array(await file.slice(10,10+maxSize).arrayBuffer());
        let offset=0;
        while(offset+6<bytes.length){
          let id,size,headerSize;
          if(version===2){id=String.fromCharCode(...bytes.slice(offset,offset+3));size=(bytes[offset+3]<<16)|(bytes[offset+4]<<8)|bytes[offset+5];headerSize=6;}
          else{id=String.fromCharCode(...bytes.slice(offset,offset+4));size=version>=4?((bytes[offset+4]<<21)|(bytes[offset+5]<<14)|(bytes[offset+6]<<7)|bytes[offset+7]):((bytes[offset+4]<<24)|(bytes[offset+5]<<16)|(bytes[offset+6]<<8)|bytes[offset+7]);headerSize=10;}
          if(!id.trim()||/^\x00+$/.test(id)||!Number.isFinite(size)||size<=0||offset+headerSize+size>bytes.length)break;
          const frame=bytes.slice(offset+headerSize,offset+headerSize+size);
          const map=version===2?{TT2:'title',TP1:'artist',TAL:'album'}:{TIT2:'title',TPE1:'artist',TALB:'album'};
          const field=map[id];
          if(field&&!result[field]&&frame.length>1)result[field]=decodeText(frame.slice(1),frame[0]);
          offset+=headerSize+size;
        }
      }
    }catch(error){console.warn('WAVE: ID3-Tags konnten nicht gelesen werden.',error);}
    if(!result.title||!result.artist||!result.album){
      try{
        if(file.size>=128){
          const tail=new Uint8Array(await file.slice(file.size-128).arrayBuffer());
          if(String.fromCharCode(...tail.slice(0,3))==='TAG'){
            const read=(a,b)=>new TextDecoder('windows-1252').decode(tail.slice(a,b)).replace(/\0/g,'').trim();
            result.title ||= read(3,33);result.artist ||= read(33,63);result.album ||= read(63,93);
          }
        }
      }catch(_){}
    }
    return result;
  }

  async function handleFiles(fileList) {
    const files = Array.from(fileList || []).filter(file =>
      (file.type && file.type.startsWith('audio/')) || /\.(mp3|wav|m4a|ogg|aac|flac)$/i.test(file.name)
    );
    if (!files.length) {
      showToast('Bitte wähle eine Audiodatei aus.');
      return;
    }

    let added = 0, replaced = 0, skipped = 0;
    const metadataTargets = [];
    for (const file of files) {
      const filenameInfo = getTrackInfoFromFilename(file.name);
      const embedded = wavePrefs.readId3Tags ? await readMp3Id3Metadata(file) : {};
      const info = { title: embedded.title || filenameInfo.title, artist: embedded.artist || filenameInfo.artist, album: embedded.album || 'Lokale Musik' };
      const fingerprint = await getFileFingerprint(file);
      const normalized = value => String(value || '').toLowerCase()
        .replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
      const lowerName = file.name.toLowerCase();
      const existing = tracks.find(track =>
        (fingerprint && track.fileHash && track.fileHash === fingerprint) ||
        (track.fileName && track.fileName.toLowerCase() === lowerName) ||
        (normalized(track.title) === normalized(info.title) &&
         (info.artist === 'Unbekannter Künstler' || normalized(track.artist) === normalized(info.artist)))
      );

      if (existing) {
        if (existing.fileHash === fingerprint && existing.fileName === file.name && existing.audioUrl) {
          skipped++;
          continue;
        }
        const replace = window.confirm(
          `„${existing.title}“ ist bereits in deiner Bibliothek.\n\nMöchtest du den vorhandenen Song durch „${file.name}“ ersetzen bzw. aktualisieren?`
        );
        if (!replace) { skipped++; continue; }

        if (existing.audioUrl && existing.audioUrl.startsWith('blob:')) URL.revokeObjectURL(existing.audioUrl);
        const oldArtworkKey = artworkKey(existing);
        syncWrappedTrackIdentity(existing, info, file.name);
        existing.audioUrl = URL.createObjectURL(file);
        existing.fileName = file.name;
        existing.fileHash = fingerprint || existing.fileHash || '';
        existing.localFile = true;
        existing.artwork = '';
        existing.duration = '…';
        if (oldArtworkKey !== artworkKey(existing)) {
          delete artworkCache[oldArtworkKey];
          try { localStorage.setItem('wave_artwork_cache', JSON.stringify(artworkCache)); } catch (_) {}
        }
        await persistLocalAudio(existing, file);
        metadataTargets.push(existing);
        replaced++;
        const probe = new Audio();
        probe.preload = 'metadata';
        probe.src = existing.audioUrl;
        probe.addEventListener('loadedmetadata', async () => {
          if (Number.isFinite(probe.duration)) {
            existing.duration = formatTime(probe.duration);
            await persistLocalAudio(existing, file);
            renderView();
          }
        }, { once: true });
        continue;
      }

      const url = URL.createObjectURL(file);
      const track = {
        id: 'local-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
        title: info.title, artist: info.artist, album: info.album, duration: '…',
        keywords: [info.title.toLowerCase(), info.artist.toLowerCase()],
        gradient: gradients[tracks.length % gradients.length], audioUrl: url,
        fileName: file.name, fileHash: fingerprint, localFile: true, artwork: ''
      };
      tracks.push(track);
      await persistLocalAudio(track, file);
      metadataTargets.push(track);
      added++;

      const probe = new Audio();
      probe.preload = 'metadata';
      probe.src = url;
      probe.addEventListener('loadedmetadata', async () => {
        if (Number.isFinite(probe.duration)) {
          track.duration = formatTime(probe.duration);
          await persistLocalAudio(track, file);
          renderView();
        }
      }, { once: true });
    }

    if (wavePrefs.autoMetadata && navigator.onLine) {
      for (const track of metadataTargets) await enrichTrackMetadata(track);
    }
    renderAll();
    tracks.forEach(track => { if (!track.artwork) fetchTrackArtwork(track); });
    const parts = [];
    if (added) parts.push(`${added} neu`);
    if (replaced) parts.push(`${replaced} aktualisiert`);
    if (skipped) parts.push(`${skipped} übersprungen`);
    showToast(parts.length ? `Import abgeschlossen: ${parts.join(', ')}.` : 'Keine Änderungen vorgenommen.');
    if (tracks.length && !isPlaying) {
      const firstReadyIdx = tracks.findIndex(track => track.audioUrl);
      if (firstReadyIdx !== -1) playTrackById(tracks[firstReadyIdx].id);
    }
  }

  function formatTime(sec) {
    if (isNaN(sec)) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  function playTrackById(id) {
    const idx = tracks.findIndex(t => t.id === id);
    if (idx === -1) return;
    currentTrackIndex = idx;
    const track = tracks[currentTrackIndex];

    updatePlayerUI();

    if (!track.audioUrl) {
      showToast(`Bitte lade zuerst die MP3 für "${track.title}" über "MP3s laden".`);
      openMp3Picker();
      return;
    }

    if (audio.src !== track.audioUrl) {
      audio.src = track.audioUrl;
      recordPlay(track);
    } else if (audio.paused) {
      recordPlay(track);
    }
    ensureVocalProcessing();
    if (loudnessGainNode && vocalAudioContext) loudnessGainNode.gain.setTargetAtTime(1, vocalAudioContext.currentTime, 0.12);
    if (vocalAudioContext && vocalAudioContext.state === 'suspended') vocalAudioContext.resume().catch(() => {});
    if (vocalReductionValue > 0) setVocalReduction(vocalReductionValue);
    audio.play().then(() => {
      isPlaying = true;
      updatePlayerUI();
      renderView();
      if (lyricsPanelOpen) { renderLiveLyrics(); if (!getTrackLyrics(track).length) autoFetchLyricsForCurrentTrack(false); }
    }).catch(() => {
      showToast('Wiedergabe konnte nicht gestartet werden.');
    });
  }

  function togglePlay() {
    const track = tracks[currentTrackIndex];
    if (!track) return;

    if (!track.audioUrl) {
      playTrackById(track.id);
      return;
    }

    if (isPlaying) {
      audio.pause();
      isPlaying = false;
    } else {
      if (!audio.src) audio.src = track.audioUrl;
      recordPlay(track);
      ensureVocalProcessing();
      if (vocalAudioContext && vocalAudioContext.state === 'suspended') vocalAudioContext.resume().catch(() => {});
      audio.play().then(() => { isPlaying = true; updatePlayerUI(); }).catch(() => showToast('Wiedergabe konnte nicht gestartet werden.'));
      isPlaying = true;
    }
    updatePlayerUI();
    renderView();
  }

  function nextTrack(manual) {
    if (manual) { wrappedStats.skips = (wrappedStats.skips || 0) + 1; saveWrappedStats(); }
    if (!tracks.length) return;
    if (djModeEnabled) { if (isPlaying) startDjTransition(Boolean(manual)); else { const smartNext=getNextDjTrack(); if(smartNext) playTrackById(smartNext.id); } return; }
    if (playQueue.length) {
      const queuedId = playQueue.shift();
      persistPlayQueue();
      renderQueueIfVisible();
      playTrackById(queuedId);
      return;
    }
    if (isShuffle) {
      let nextIdx = Math.floor(Math.random() * tracks.length);
      if (tracks.length > 1 && nextIdx === currentTrackIndex) {
        nextIdx = (currentTrackIndex + 1) % tracks.length;
      }
      currentTrackIndex = nextIdx;
    } else {
      currentTrackIndex = (currentTrackIndex + 1) % tracks.length;
    }
    playTrackById(tracks[currentTrackIndex].id);
  }

  function prevTrack() {
    if (audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    currentTrackIndex = (currentTrackIndex - 1 + tracks.length) % tracks.length;
    playTrackById(tracks[currentTrackIndex].id);
  }

  function seekAudio(e) {
    if (!audio.duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    audio.currentTime = (clickX / rect.width) * audio.duration;
  }

  function setVolume(val) {
    const volume = Math.max(0,Math.min(1,parseFloat(val)||0));
    localStorage.setItem('wave_volume',String(volume));
    if (djTransitioning) djApplyCrossfade(djCrossfadeValue, volume);
    else audio.volume = volume;
  }

  // Gentle automatic gain control + peak compression keeps tracks at a more even perceived level.
  function startLoudnessStabilizer() {
    if (!loudnessAnalyser || !loudnessGainNode || !vocalAudioContext) return;
    if (loudnessRaf) cancelAnimationFrame(loudnessRaf);
    const samples = new Float32Array(loudnessAnalyser.fftSize);
    const measure = () => {
      if (audio.paused || !isPlaying) { loudnessRaf = 0; return; }
      loudnessAnalyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
      const rms = Math.sqrt(sum / samples.length);
      if (rms > 0.006) {
        const desired = Math.max(0.65, Math.min(2.15, 0.115 / rms));
        loudnessGainNode.gain.setTargetAtTime(desired, vocalAudioContext.currentTime, 0.55);
      }
      loudnessRaf = requestAnimationFrame(measure);
    };
    loudnessRaf = requestAnimationFrame(measure);
  }
  audio.addEventListener('play', () => {
    if (vocalAudioContext && vocalAudioContext.state === 'suspended') vocalAudioContext.resume().catch(() => {});
    startLoudnessStabilizer();
  });
  audio.addEventListener('pause', () => {
    if (loudnessRaf) { cancelAnimationFrame(loudnessRaf); loudnessRaf = 0; }
  });

  function toggleShuffle() {
    isShuffle = !isShuffle;
    document.getElementById('shuffleBtn').classList.toggle('active', isShuffle);
    showToast(isShuffle ? 'Zufallswiedergabe aktiviert' : 'Zufallswiedergabe deaktiviert');
  }

  function toggleRepeat() {
    repeatMode = (repeatMode + 1) % 3;
    isRepeat = repeatMode === 2;
    localStorage.setItem('wave_repeat_mode', String(repeatMode));
    const button = document.getElementById('repeatBtn');
    button.classList.toggle('active', repeatMode !== 0);
    button.title = repeatMode === 0 ? 'Wiederholen: Aus' : repeatMode === 1 ? 'Wiederholen: Gesamte Warteschlange' : 'Wiederholen: Einzelner Song';
    showToast(repeatMode === 0 ? 'Wiederholung ausgeschaltet' : repeatMode === 1 ? 'Wiederholung der Warteschlange aktiviert' : 'Einzelnen Song wiederholen aktiviert');
  }
  function syncRepeatButton() {
    const button = document.getElementById('repeatBtn');
    if (!button) return;
    button.classList.toggle('active', repeatMode !== 0);
    button.title = repeatMode === 0 ? 'Wiederholen: Aus' : repeatMode === 1 ? 'Wiederholen: Gesamte Warteschlange' : 'Wiederholen: Einzelner Song';
  }
  syncRepeatButton();

  function toggleLike(id, e) {
    if (e) e.stopPropagation();
    if (favorites.includes(id)) {
      favorites = favorites.filter(f => f !== id);
      showToast('Aus Favoriten entfernt');
    } else {
      favorites.push(id);
      showToast('Zu Favoriten hinzugefügt');
    }
    localStorage.setItem('wave_favorites', JSON.stringify(favorites));
    updatePlayerUI();
    renderView();
  }

  function toggleCurrentLike() {
    const track = tracks[currentTrackIndex];
    if (track) toggleLike(track.id);
  }

  function updatePlayerUI() {
    const track = tracks[currentTrackIndex];
    if (!track) return;

    document.getElementById('playerTitle').textContent = track.title;
    document.getElementById('playerArtist').textContent = track.artist;
    if (lyricsPanelOpen) renderLiveLyrics();

    const cover = document.getElementById('playerCover');
    cover.style.background = track.gradient;
    cover.innerHTML = artworkMarkup(track, '');
    cover.classList.toggle('spinning', isPlaying);

    const playIcon = document.getElementById('playIcon');
    playIcon.innerHTML = isPlaying
      ? '<path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>'
      : '<path d="M8 5v14l11-7z"/>';

    const likeBtn = document.getElementById('playerLikeBtn');
    likeBtn.classList.toggle('liked', favorites.includes(track.id));
  }


  function parseLrc(text) {
    const lines = [];
    const offsetMatch = text.match(/^\[offset:([+-]?\d+)\]/im);
    const offset = offsetMatch ? Number(offsetMatch[1]) / 1000 : 0;
    for (const rawLine of text.split(/\r?\n/)) {
      const matches = [...rawLine.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
      if (!matches.length) continue;
      const lyricText = rawLine.replace(/\[(?:\d{1,2}):(?:\d{2})(?:[.:]\d{1,3})?\]/g, '').trim();
      for (const match of matches) {
        const fraction = match[3] ? Number(`0.${match[3]}`) : 0;
        const time = Math.max(0, Number(match[1]) * 60 + Number(match[2]) + fraction + offset);
        lines.push({ time, text: lyricText });
      }
    }
    return lines.sort((a,b) => a.time - b.time);
  }

  // Stabiler Schlüssel: dieselbe Songdatei findet ihre Lyrics auch nach erneutem Import wieder.
  function getLyricsKey(track) {
    const normalize = value => String(value || '').normalize('NFKD').toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ').trim();
    return 'song:' + [normalize(track.title), normalize(track.artist), normalize(track.fileName || '')].join('|');
  }

  function getTrackLyrics(track) {
    if (!track) return [];
    const key = getLyricsKey(track);
    if (lyricsByTrack[key]) return lyricsByTrack[key];
    // Alte Versionen speicherten anhand der temporären Track-ID.
    if (lyricsByTrack[track.id]) {
      lyricsByTrack[key] = lyricsByTrack[track.id];
      try { localStorage.setItem('wave_lyrics_by_track', JSON.stringify(lyricsByTrack)); } catch (_) {}
      return lyricsByTrack[key];
    }
    return [];
  }

  function saveLyricsStore() {
    try { localStorage.setItem('wave_lyrics_by_track', JSON.stringify(lyricsByTrack)); }
    catch (_) { showToast('Speicher voll – exportiere bitte ein Lyrics-Backup.'); }
  }

  const lyricsLookupInFlight = new Set();
  const lyricsLookupMisses = (() => { try { return JSON.parse(localStorage.getItem('wave_lyrics_lookup_misses') || '{}'); } catch (_) { return {}; } })();
  function normalizeLyricsMatch(value) {
    return String(value || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function lyricsMatchScore(track, result) {
    const titleA = normalizeLyricsMatch(track.title), titleB = normalizeLyricsMatch(result.trackName || result.name);
    const artistA = normalizeLyricsMatch(track.artist), artistB = normalizeLyricsMatch(result.artistName);
    const titleScore = titleA === titleB ? 1 : (titleA && titleB && (titleA.includes(titleB) || titleB.includes(titleA)) ? .86 : 0);
    const artistScore = artistA === artistB ? 1 : (artistA && artistB && (artistA.includes(artistB) || artistB.includes(artistA)) ? .82 : 0);
    return titleScore * .62 + artistScore * .38;
  }
  async function autoFetchLyricsForCurrentTrack(force = false) {
    const track = tracks[currentTrackIndex];
    if (!track) { showToast('Wähle zuerst einen Song aus.'); return; }
    if (!navigator.onLine) { if (force) showToast('Für die automatische Lyrics-Suche wird Internet benötigt.'); return; }
    if (getTrackLyrics(track).length) { if (force) showToast('Für diesen Song sind bereits Lyrics gespeichert.'); return; }
    const key = getLyricsKey(track);
    if (lyricsLookupInFlight.has(key)) return;
    const missAt = Number(lyricsLookupMisses[key] || 0);
    if (!force && missAt && Date.now() - missAt < 7 * 86400000) return;
    lyricsLookupInFlight.add(key);
    const button = document.getElementById('autoLyricsButton');
    if (button) { button.disabled = true; button.textContent = 'Suche läuft…'; }
    try {
      const params = new URLSearchParams({track_name:track.title, artist_name:track.artist});
      if (track.album && track.album !== 'Unbekanntes Album') params.set('album_name', track.album);
      const durationSeconds = Number.isFinite(audio.duration) && audio.duration > 0
        ? Math.round(audio.duration)
        : (() => { const m = String(track.duration || '').match(/^(\d+):(\d{1,2})$/); return m ? Number(m[1]) * 60 + Number(m[2]) : 0; })();
      if (durationSeconds > 0) params.set('duration', String(durationSeconds));
      const headers = {'X-User-Agent':'WAVE Music Player/1.3.1 (https://github.com/leonweber16004-boop/WAVE-Music-Player)'};
      let record = null;
      const exactResponse = await fetch('https://lrclib.net/api/get?' + params.toString(), {headers});
      if (exactResponse.ok) record = await exactResponse.json();
      else if (exactResponse.status === 429) throw new Error('Lyrics-Dienst ist gerade ausgelastet. Bitte später erneut versuchen.');
      if (!record || !record.syncedLyrics) {
        await new Promise(resolve => setTimeout(resolve, 350));
        const searchParams = new URLSearchParams({track_name:track.title, artist_name:track.artist});
        const searchResponse = await fetch('https://lrclib.net/api/search?' + searchParams.toString(), {headers});
        if (searchResponse.status === 429) throw new Error('Lyrics-Dienst ist gerade ausgelastet. Bitte später erneut versuchen.');
        if (searchResponse.ok) {
          const candidates = await searchResponse.json();
          record = (Array.isArray(candidates) ? candidates : [])
            .filter(item => item.syncedLyrics && lyricsMatchScore(track, item) >= .9)
            .sort((a,b) => lyricsMatchScore(track,b) - lyricsMatchScore(track,a))[0] || null;
        }
      }
      if (!record || !record.syncedLyrics) {
        lyricsLookupMisses[key] = Date.now();
        localStorage.setItem('wave_lyrics_lookup_misses', JSON.stringify(lyricsLookupMisses));
        if (force) showToast('Keine passenden synchronisierten Lyrics gefunden.');
        return;
      }
      const parsed = parseLrc(record.syncedLyrics);
      if (!parsed.length) { if (force) showToast('Der Online-Treffer enthielt keine gültigen Zeitmarken.'); return; }
      lyricsByTrack[key] = parsed;
      lyricsByTrack[track.id] = parsed;
      saveLyricsStore();
      lyricsRenderedKey = '';
      activeLyricIndex = -1;
      if (tracks[currentTrackIndex] && tracks[currentTrackIndex].id === track.id && lyricsPanelOpen) renderLiveLyrics();
      showToast('Synchronisierte Lyrics für "' + track.title + '" hinzugefügt.');
    } catch (error) {
      console.warn('WAVE LRCLIB lookup', error);
      if (force) showToast(error.message || 'Lyrics konnten gerade nicht online gesucht werden.');
    } finally {
      lyricsLookupInFlight.delete(key);
      if (button) { button.disabled = false; button.textContent = '♫ Lyrics online suchen'; }
    }
  }

  function openLyrics() {
    lyricsPanelOpen = true;
    document.getElementById('lyricsOverlay').classList.add('open');
    renderLiveLyrics();
    const track = tracks[currentTrackIndex];
    if (track && !getTrackLyrics(track).length) autoFetchLyricsForCurrentTrack(false);
    if (audio.src && vocalReductionValue > 0) setVocalReduction(vocalReductionValue);
  }

  function closeLyrics() {
    lyricsPanelOpen = false;
    document.getElementById('lyricsOverlay').classList.remove('open');
  }

  function openLyricsPicker() {
    const track = tracks[currentTrackIndex];
    if (!track) {
      showToast('Wähle zuerst einen Song aus.');
      return;
    }
    document.getElementById('lyricsInput').click();
  }

  function handleLyricsFile(files) {
    const file = files && files[0];
    const track = tracks[currentTrackIndex];
    if (!file || !track) return;
    if (!/\.lrc$/i.test(file.name)) {
      showToast('Bitte eine .lrc-Datei auswählen.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseLrc(String(reader.result || ''));
      if (!parsed.length) {
        showToast('In dieser LRC-Datei wurden keine Zeitmarken gefunden.');
        return;
      }
      lyricsByTrack[getLyricsKey(track)] = parsed;
      lyricsByTrack[track.id] = parsed; // Rückwärtskompatibilität mit älteren Versionen
      lyricsRenderedKey = '';
      saveLyricsStore();
      activeLyricIndex = -1;
      renderLiveLyrics();
      showToast(`Lyrics für „${track.title}“ geladen.`);
    };
    reader.onerror = () => showToast('Die Lyrics-Datei konnte nicht gelesen werden.');
    reader.readAsText(file, 'UTF-8');
    document.getElementById('lyricsInput').value = '';
  }

  function exportLyricsBackup() {
    const payload = {
      app: 'WAVE Live Lyrics',
      version: 1,
      exportedAt: new Date().toISOString(),
      lyrics: Object.fromEntries(Object.entries(lyricsByTrack).filter(([key]) => key.startsWith('song:')))
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'WAVE-Lyrics-Backup.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Lyrics-Backup wurde erstellt.');
  }

  function openLyricsBackupPicker() {
    const picker = document.getElementById('lyricsBackupInput');
    if (picker) picker.click();
  }

  function handleLyricsBackup(files) {
    const file = files && files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || '{}'));
        const incoming = data.lyrics || data;
        let count = 0;
        for (const [key, lines] of Object.entries(incoming)) {
          if (key.startsWith('song:') && Array.isArray(lines) &&
              lines.every(line => Number.isFinite(Number(line.time)) && typeof line.text === 'string')) {
            lyricsByTrack[key] = lines.map(line => ({time:Number(line.time), text:line.text}));
            count++;
          }
        }
        saveLyricsStore();
        renderLiveLyrics();
        showToast(`${count} Lyrics-Einträge wiederhergestellt.`);
      } catch (_) {
        showToast('Dieses Lyrics-Backup ist ungültig.');
      }
    };
    reader.onerror = () => showToast('Das Backup konnte nicht gelesen werden.');
    reader.readAsText(file, 'UTF-8');
    document.getElementById('lyricsBackupInput').value = '';
  }

  function updateLyricsNextCue(lines, active, currentTime) {
    const cue = document.getElementById('lyricsNextCue');
    const fill = document.getElementById('lyricsNextFill');
    if (!cue || !fill) return;
    const next = active + 1;
    if (next < 0 || next >= lines.length) {
      cue.classList.remove('visible');
      return;
    }
    const untilNext = Number(lines[next].time) - currentTime;
    const leadTime = 2.4;
    if (untilNext > 0 && untilNext <= leadTime) {
      cue.classList.add('visible');
      fill.style.width = `${Math.max(0, Math.min(100, (1 - untilNext / leadTime) * 100))}%`;
    } else {
      cue.classList.remove('visible');
      fill.style.width = '0%';
    }
  }

  let lyricsRenderedKey = '';
  let lyricsRenderedLines = [];

  function positionLyricsStack(active) {
    const stage = document.getElementById('lyricsStage');
    const stack = document.getElementById('lyricsStack');
    const activeNode = stack && stack.querySelector(`[data-lyric-index="${active}"]`);
    if (!stage || !stack || !activeNode) return;
    const target = stage.clientHeight / 2 - (activeNode.offsetTop + activeNode.offsetHeight / 2);
    stack.style.transform = `translate3d(0, ${target}px, 0)`;
  }

  function renderLiveLyrics() {
    const content = document.getElementById('lyricsContent');
    const label = document.getElementById('lyricsSongLabel');
    if (!content || !label) return;
    const track = tracks[currentTrackIndex];
    if (!track) {
      lyricsRenderedKey = '';
      label.textContent = 'Kein Song ausgewählt';
      content.innerHTML = '<div class="lyrics-placeholder"><h2>Deine Lyrics</h2><p>Wähle einen Song aus und lade eine passende LRC-Datei.</p></div>';
      return;
    }
    label.textContent = `${track.title} · ${track.artist}`;
    const lines = getTrackLyrics(track);
    if (!lines.length) {
      lyricsRenderedKey = '';
      content.innerHTML = `<div class="lyrics-placeholder"><h2>Sing mit. 🎤</h2><p>Für diesen Song sind noch keine Lyrics hinterlegt. Lade eine passende <strong>.lrc-Datei</strong> mit Zeitmarken, damit WAVE die Zeilen live synchronisieren kann.</p><button class="lyrics-action" onclick="openLyricsPicker()">＋ LRC-Datei auswählen</button></div>`;
      return;
    }

    const currentTime = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    let active = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].time <= currentTime + 0.08) active = i;
      else break;
    }
    activeLyricIndex = active;
    const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
    const pct = duration ? Math.min(100, Math.max(0, currentTime / duration * 100)) : 0;
    const trackKey = getLyricsKey(track);
    const needsBuild = lyricsRenderedKey !== trackKey ||
      lyricsRenderedLines.length !== lines.length ||
      !document.getElementById('lyricsStack');

    if (needsBuild) {
      lyricsRenderedKey = trackKey;
      lyricsRenderedLines = lines;
      content.innerHTML = `<div class="lyrics-track">${escapeWrappedText(track.title)} — ${escapeWrappedText(track.artist)}</div>
        <div class="lyrics-visualizer ${isPlaying ? '' : 'paused'}" aria-hidden="true">${Array.from({length:31},(_,i)=>`<span style="animation-delay:${(i%9)*-0.11}s;height:${8+(i*7%22)}px"></span>`).join('')}</div>
        <div class="lyrics-next-cue" id="lyricsNextCue"><span class="lyrics-next-dot"></span><span>GLEICH KOMMT DIE NÄCHSTE ZEILE</span><span class="lyrics-next-track"><i id="lyricsNextFill"></i></span></div>
        <div class="lyrics-stage" id="lyricsStage"><div class="lyrics-stack" id="lyricsStack">${lines.map((line,index)=>`<div class="lyrics-line ${index===active?'active':index<active?'past':'future'}" data-lyric-index="${index}">${escapeWrappedText(line.text || '♪')}</div>`).join('')}</div></div>
        <div class="lyrics-progress"><div class="lyrics-progress-fill" id="lyricsProgressFill" style="width:${pct}%"></div></div>`;
      requestAnimationFrame(() => positionLyricsStack(active));
    } else {
      const stack = document.getElementById('lyricsStack');
      stack.querySelectorAll('.lyrics-line').forEach(node => {
        const index = Number(node.dataset.lyricIndex);
        const wasActive = node.classList.contains('active');
        node.classList.toggle('active', index === active);
        node.classList.toggle('past', index < active);
        node.classList.toggle('future', index > active);
        if (index === active && !wasActive) {
          node.classList.remove('entering');
          void node.offsetWidth;
          node.classList.add('entering');
          node.addEventListener('animationend', () => node.classList.remove('entering'), {once:true});
        }
      });
      requestAnimationFrame(() => positionLyricsStack(active));
      const progressFill = document.getElementById('lyricsProgressFill');
      if (progressFill) progressFill.style.width = `${pct}%`;
      const visualizer = content.querySelector('.lyrics-visualizer');
      if (visualizer) visualizer.classList.toggle('paused', !isPlaying);
    }
    updateLyricsNextCue(lines, active, currentTime);
  }

  function updateLiveLyrics() {
    if (!lyricsPanelOpen) return;
    const track = tracks[currentTrackIndex];
    if (!track) return;
    const lines = getTrackLyrics(track);
    if (!lines.length) return;
    let active = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].time <= audio.currentTime + 0.08) active = i;
      else break;
    }
    updateLyricsNextCue(lines, active, audio.currentTime);
    if (active !== activeLyricIndex) renderLiveLyrics();
  }

  // WAVE 1.3.2 — CC0 music catalog powered by Internet Archive.
  let freeMusicResults = [];
  let freeMusicLoading = false;
  let freeMusicQuery = '';
  let freeMusicMessage = '';
  const isCC0License = value => String(value || '').toLowerCase().includes('publicdomain/zero/1.0');

  async function searchFreeMusic(query = '') {
    freeMusicQuery = String(query || '').trim();
    freeMusicLoading = true;
    freeMusicMessage = '';
    if (currentView === 'freeMusic') renderView();
    try {
      const base = 'mediatype:audio AND licenseurl:http*publicdomain*zero*';
      const safeTerm = freeMusicQuery.replace(/[^a-zA-Z0-9\u00C0-\u024F\s-]/g, ' ').trim();
      const q = base + (safeTerm ? ' AND (title:(' + safeTerm + ') OR creator:(' + safeTerm + '))' : '');
      const url = 'https://archive.org/advancedsearch.php?q=' + encodeURIComponent(q) +
        '&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=licenseurl&fl[]=year&rows=30&page=1&output=json&sort[]=downloads+desc';
      const response = await fetch(url);
      if (!response.ok) throw new Error('Katalog nicht erreichbar (' + response.status + ')');
      const data = await response.json();
      freeMusicResults = (data.response?.docs || []).filter(item =>
        item.identifier && isCC0License(item.licenseurl)
      );
      freeMusicMessage = freeMusicResults.length
        ? 'Nur Treffer mit ausgewiesener CC0-Freigabe. Bitte Lizenzangabe auf der Quellseite vor einer Weiterverwendung prüfen.'
        : 'Keine passenden CC0-Titel gefunden. Versuche einen anderen Suchbegriff.';
    } catch (error) {
      freeMusicResults = [];
      freeMusicMessage = 'Freie Musik konnte gerade nicht geladen werden: ' + error.message;
    } finally {
      freeMusicLoading = false;
      if (currentView === 'freeMusic') renderView();
    }
  }

  async function playFreeMusic(identifier) {
    const item = freeMusicResults.find(x => x.identifier === identifier);
    if (!item) return;
    showToast('Song wird vorbereitet …');
    try {
      const response = await fetch('https://archive.org/metadata/' + encodeURIComponent(identifier));
      if (!response.ok) throw new Error('Song-Metadaten nicht erreichbar');
      const metadata = await response.json();
      const license = String(metadata.metadata?.licenseurl || item.licenseurl || '');
      if (!isCC0License(license)) throw new Error('Für diesen Titel konnte keine CC0-Freigabe bestätigt werden.');
      const candidates = (metadata.files || []).filter(file => {
        const name = String(file.name || '').toLowerCase();
        const extension = name.split('.').pop();
        return file.source === 'original' && ['mp3','ogg','wav','flac','m4a'].includes(extension) &&
          !name.endsWith('_meta.xml') && !name.endsWith('_files.xml') && Number(file.size || 0) < 150000000;
      });
      candidates.sort((a,b) => {
        const rank = name => name.toLowerCase().endsWith('.mp3') ? 0 : name.toLowerCase().endsWith('.ogg') ? 1 : name.toLowerCase().endsWith('.m4a') ? 2 : 3;
        return rank(a.name)-rank(b.name);
      });
      const file = candidates[0];
      if (!file) throw new Error('Keine direkt abspielbare Audiodatei gefunden.');
      const title = String(metadata.metadata?.title || item.title || 'Unbekannter Titel');
      const creator = metadata.metadata?.creator;
      const artist = Array.isArray(creator) ? creator.join(', ') : String(creator || 'Unbekannter Künstler');
      const id = 'ia-' + identifier;
      let track = tracks.find(x => x.id === id);
      if (!track) {
        const duration = Number(file.length || 0);
        track = {
          id, title, artist, album: 'CC0 · Internet Archive',
          duration: duration > 0 ? formatTime(duration) : '—',
          gradient: 'linear-gradient(135deg,#0f766e,#6366f1)',
          audioUrl: 'https://archive.org/download/' + encodeURIComponent(identifier) + '/' + encodeURIComponent(file.name),
          fileName: file.name, artwork: 'https://archive.org/services/img/' + encodeURIComponent(identifier),
          licenseurl: license, isFreeCatalogTrack: true
        };
        tracks.push(track);
      } else {
        track.audioUrl = 'https://archive.org/download/' + encodeURIComponent(identifier) + '/' + encodeURIComponent(file.name);
      }
      playTrackById(track.id);
    } catch (error) {
      showToast('Song konnte nicht gestartet werden: ' + error.message);
    }
  }

  function renderFreeMusicView() {
    const cards = freeMusicResults.map(item => {
      const creator = Array.isArray(item.creator) ? item.creator.join(', ') : (item.creator || 'Unbekannter Künstler');
      const identifier = String(item.identifier || '').replace(/[^a-zA-Z0-9._-]/g, '');
      return `<article class="album-card free-music-card">
        <div class="cover-wrapper"><div class="cover-art" style="background:linear-gradient(135deg,#0f766e,#6366f1);font-size:58px">♫</div></div>
        <div class="card-title">${escapeWrappedText(item.title || 'Unbekannter Titel')}</div>
        <div class="card-artist">${escapeWrappedText(creator)}</div>
        <span class="status-badge ready">CC0 · ohne Namensnennung</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
          <button class="btn-primary" type="button" data-free-music="${identifier}">▶ Abspielen</button>
          <a class="btn-secondary" style="text-decoration:none" href="https://archive.org/details/${encodeURIComponent(identifier)}" target="_blank" rel="noopener noreferrer">Quelle & Lizenz</a>
        </div>
      </article>`;
    }).join('');
    return `<section class="queue-panel" style="margin-bottom:20px">
      <div class="queue-head"><div><span class="wave-v3-tag">FREE TO PLAY</span><h2 style="margin-top:12px">CC0 Music Library</h2>
      <p style="color:#9ba8b7;font-size:13px;margin-top:5px">Kostenlos abspielbare Musik mit ausgewiesener CC0-Freigabe – keine Namensnennung erforderlich.</p></div>
      <button class="v3-action" type="button" onclick="searchFreeMusic(freeMusicQuery)">↻ Neu laden</button></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin:12px 0">
        <input id="freeMusicSearch" value="${escapeWrappedText(freeMusicQuery)}" placeholder="Musik suchen …" style="flex:1;min-width:180px;padding:12px 15px;border-radius:999px;border:1px solid #ffffff25;background:#0d141d;color:#fff">
        <button class="btn-primary" type="button" onclick="searchFreeMusic(document.getElementById('freeMusicSearch').value)">Suchen</button>
      </div>
      <p style="color:#9ba8b7;font-size:12px;line-height:1.5">${escapeWrappedText(freeMusicMessage || 'Durchsuche den Internet-Archive-Katalog nach CC0-Musik.')}</p>
    </section>
    ${freeMusicLoading ? '<div class="queue-empty">Freie Musik wird gesucht …</div>' : cards ? '<div class="cards-grid">' + cards + '</div>' : '<div class="queue-empty">Noch keine Titel geladen. Suche nach Musik oder lade den Katalog neu.</div>'}`;
  }

  // Navigation & Views
  function switchView(view, playlistId = null) {
    currentView = view;
    activePlaylistId = playlistId;
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.view === view && !playlistId);
    });
    renderView();
  }

  function handleSearch(val) {
    searchQuery = val.trim().toLowerCase();
    if (searchQuery && currentView !== 'search') {
      currentView = 'search';
      document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.view === 'search');
      });
    }
    renderView();
  }

  function toggleSort() {
    sortMode = sortMode === 'default' ? 'title' : 'default';
    document.getElementById('sortLabel').textContent = sortMode === 'title' ? 'Titel (A–Z)' : 'Standard';
    renderView();
  }

  function getFilteredTracks(sourceList) {
    let list = [...sourceList];
    if (searchQuery) {
      list = list.filter(t =>
        t.title.toLowerCase().includes(searchQuery) ||
        t.artist.toLowerCase().includes(searchQuery) ||
        t.album.toLowerCase().includes(searchQuery)
      );
    }
    if (sortMode === 'title') {
      list.sort((a, b) => a.title.localeCompare(b.title));
    }
    return list;
  }

  function renderSidebarPlaylists() {
    const container = document.getElementById('sidebarPlaylists');
    container.innerHTML = playlists.map(pl => `
      <button class="nav-btn ${currentView === 'playlist' && activePlaylistId === pl.id ? 'active' : ''}"
              onclick="switchView('playlist', '${pl.id}')">
        <svg viewBox="0 0 24 24"><path d="M15 6H3v2h12V6zm0 4H3v2h12v-2zM3 16h8v-2H3v2zM17 6v8.18c-.31-.11-.65-.18-1-.18-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3V8h3V6h-5z"/></svg>
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeWrappedText(pl.name)}</span>
      </button>
    `).join('');
  }

  function renderTrackTable(list, playlistContextId = null) {
    if (!list.length) {
      return `<p style="color:var(--text-muted);padding:20px 0;">Keine Songs in dieser Ansicht gefunden.</p>`;
    }

    return `
      <table class="track-table">
        <thead>
          <tr>
            <th style="width:45px;">#</th>
            <th>Titel</th>
            <th>Album</th>
            <th>Status</th>
            <th>Dauer</th>
            <th style="text-align:right;">Aktionen</th>
          </tr>
        </thead>
        <tbody>
          ${list.map((t, index) => {
            const isCurrent = tracks[currentTrackIndex]?.id === t.id;
            const isLiked = favorites.includes(t.id);
            return `
              <tr class="track-row ${isCurrent ? 'active' : ''}" onclick="playTrackById('${t.id}')">
                <td>
                  ${isCurrent && isPlaying
                    ? `<div class="eq-bars"><span></span><span></span><span></span></div>`
                    : index + 1}
                </td>
                <td>
                  <div class="track-info-cell">
                    <div class="mini-cover" style="background:${t.gradient};">${artworkMarkup(t, '')}</div>
                    <div>
                      <div class="track-title-text">${escapeWrappedText(t.title)}</div>
                      <div style="font-size:12px;color:var(--text-muted);">${escapeWrappedText(t.artist)}</div>
                      <small class="wave-file-name">${wavePrefs.showFileNames?escapeWrappedText(t.fileName||""):""}</small>
                    </div>
                  </div>
                </td>
                <td style="color:var(--text-muted);">${escapeWrappedText(t.album||"")}</td>
                <td>
                  <span class="status-badge ${t.audioUrl ? 'ready' : ''}">
                    ${t.audioUrl ? 'MP3 bereit' : 'MP3 wählen'}
                  </span>
                </td>
                <td style="color:var(--text-muted);">${t.duration}</td>
                <td style="text-align:right;" onclick="event.stopPropagation()">
                  <button class="icon-btn ${isLiked ? 'liked' : ''}" onclick="toggleLike('${t.id}', event)" title="Favorit">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
                  </button>
                  <button class="icon-btn track-add-queue" onclick="enqueueTrack('${t.id}', event)" title="In Warteschlange">＋</button>
                  <button class="icon-btn" onclick="openAddModal('${t.id}')" title="Zu Playlist hinzufügen">+</button>
                  <button class="icon-btn wave-edit-track" onclick="editTrackInfo('${t.id}')" title="Songinformationen bearbeiten">✎</button>
                  <button class="icon-btn wave-delete-track" onclick="deleteTrack('${t.id}')" title="Song löschen">⌫</button>
                  ${playlistContextId ? `<button class="icon-btn" onclick="removeFromPlaylist('${playlistContextId}', '${t.id}')" title="Aus Playlist entfernen">✕</button>` : ''}
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
  }


  let wrappedSlideIndex = 0;

  function renderWrappedExperience(container) {
    const totalPlays = Object.entries(wrappedStats.plays || {}).reduce((sum, [, count]) => sum + Number(count || 0), 0);
    const totalSeconds = Math.max(0, wrappedStats.seconds || 0);
    const totalMinutes = Math.floor(totalSeconds / 60);
    const hours = Math.floor(totalMinutes / 60), mins = totalMinutes % 60;

    const metaTracks = Object.entries(wrappedStats.meta || {})
      .filter(([k]) => !tracks.some(t => wrappedTrackKey(t) === k))
      .map(([k, m]) => ({id: k, title: m.title, artist: m.artist, fileName: m.fileName || '', gradient: ''}));
    const playedTracks = [...tracks, ...metaTracks].map(track => ({...track, playCount:trackPlayCount(track), listenSeconds:trackListenSeconds(track)}))
      .filter(track => track.playCount > 0 || track.listenSeconds > 0);
    const maxTrackPlays = Math.max(1, ...playedTracks.map(t=>t.playCount));
    const maxTrackTime = Math.max(1, ...playedTracks.map(t=>t.listenSeconds));
    const rankedTracks = playedTracks.map(track => ({...track, score:(track.playCount/maxTrackPlays + track.listenSeconds/maxTrackTime)*50}))
      .sort((a,b)=>b.score-a.score || b.listenSeconds-a.listenSeconds || b.playCount-a.playCount);

    const artistMap = {};
    playedTracks.forEach(track => {
      const artist = track.artist || 'Unbekannter Künstler';
      if (!artistMap[artist]) artistMap[artist] = {artist,plays:0,seconds:0,songs:0};
      artistMap[artist].plays += track.playCount;
      artistMap[artist].seconds += track.listenSeconds;
      artistMap[artist].songs += 1;
    });
    const artistList = Object.values(artistMap);
    const maxArtistPlays = Math.max(1,...artistList.map(a=>a.plays));
    const maxArtistTime = Math.max(1,...artistList.map(a=>a.seconds));
    const rankedArtists = artistList.map(a=>({...a,score:(a.plays/maxArtistPlays+a.seconds/maxArtistTime)*50}))
      .sort((a,b)=>b.score-a.score || b.seconds-a.seconds || b.plays-a.plays);

    const topTrack = rankedTracks[0], topArtist = rankedArtists[0];
    const libraryCount = tracks.length, uniquePlayed = playedTracks.length;

    const hrs = wrappedStats.hours, wdRaw = wrappedStats.weekdays;
    const hrSum = hrs.reduce((a, b) => a + b, 0);
    const peakHour = hrs.indexOf(Math.max(...hrs));
    const dayNames = ['Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'];
    const wdOrdered = [1,2,3,4,5,6,0].map(i => wdRaw[i]);
    const wdSum = wdOrdered.reduce((a, b) => a + b, 0);
    const peakWd = wdOrdered.indexOf(Math.max(...wdOrdered));
    const streaks = wrappedStreaks();
    const persona = wrappedPersona(totalPlays, topTrack);
    const bestDay = Object.entries(wrappedStats.days || {}).sort((a, b) => b[1] - a[1])[0];
    const partOfDay = h => h >= 5 && h < 11 ? 'am Morgen' : h >= 11 && h < 17 ? 'tagsüber' : h >= 17 && h < 22 ? 'am Abend' : 'in der Nacht';
    const avgPerDay = streaks.active ? totalSeconds / streaks.active : 0;
    const discoveryRate = totalPlays ? Math.round(uniquePlayed / totalPlays * 100) : 0;
    wrappedLast = {totalPlays, totalSeconds, rankedTracks, rankedArtists, persona, streaks, uniquePlayed};

    const trackRows = rankedTracks.slice(0,5).map((t,i)=>`<div class="wrapped-rank" style="animation-delay:${i*90}ms">
      <div class="wrapped-rank-num">${i+1}</div><div class="wrapped-rank-info"><div class="wrapped-cover-thumb" style="background:${t.gradient||'#222'}">${artworkMarkup(t, '')}</div><div class="wrapped-rank-details"><div class="wrapped-rank-title">${escapeWrappedText(t.title)}</div>
      <div class="wrapped-rank-sub">${escapeWrappedText(t.artist)} · ${t.score.toFixed(0)} Ranking-Punkte</div>
      <div class="wrapped-rank-meter"><i style="width:${Math.max(5,t.score)}%"></i></div></div></div>
      <div class="wrapped-rank-count">${t.playCount}×<small>${formatListenTime(t.listenSeconds)}</small></div></div>`).join('');

    const artistRows = rankedArtists.slice(0,5).map((a,i)=>`<div class="wrapped-rank" style="animation-delay:${i*90}ms">
      <div class="wrapped-rank-num">${i+1}</div><div><div class="wrapped-rank-title">${escapeWrappedText(a.artist)}</div>
      <div class="wrapped-rank-sub">${a.songs} verschiedene ${a.songs===1?'Songs':'Songs'} · ${a.score.toFixed(0)} Ranking-Punkte</div>
      <div class="wrapped-rank-meter"><i style="width:${Math.max(5,a.score)}%"></i></div></div>
      <div class="wrapped-rank-count">${a.plays}×<small>${formatListenTime(a.seconds)}</small></div></div>`).join('');

    const slides = [
      {kicker:'DEIN SOUND. DEINE STORY.',title:'WAVE<br>WRAPPED.',copy:'Mach dich bereit für deine persönliche Musik-Story – mit großen Momenten, überraschenden Zahlen und deinen Top-Favoriten.',extra:`<div class="wrapped-hero-art"><span>♫</span></div><div class="wrapped-eq">${Array.from({length:25},(_,i)=>`<i style="animation-delay:${i*-.07}s"></i>`).join('')}</div><span class="wrapped-chip">🎧 ${libraryCount} Songs in deiner Bibliothek</span><span class="wrapped-chip">✨ Deine persönliche Statistik</span>`},
      {kicker:'DU HAST PLAY GEDRÜCKT',title:`<span class="wrapped-number">${totalPlays.toLocaleString('de-DE')}</span>`,copy:totalPlays?'So oft hast du einen Song gestartet. Von spontanen Entdeckungen bis zu Tracks, die einfach immer wieder laufen mussten.':'Sobald du Musik über WAVE abspielst, beginnt deine persönliche Statistik.',extra:`<span class="wrapped-chip">▶ ${uniquePlayed} verschiedene Songs gehört</span><span class="wrapped-chip">📚 ${libraryCount} Songs in der Sammlung</span>`},
      {kicker:'ZEIT, DIE DIR GEHÖRT',title:`<span class="wrapped-number">${hours>0?`${hours}h`:`${mins}m`}</span>`,copy:totalSeconds>0?`Das sind ${hours} Stunden und ${mins} Minuten Musik. Deine WAVE-Zeit läuft mit, solange ein Song spielt.`:'Deine Hörzeit wird automatisch gezählt, während Musik läuft.',extra:`<span class="wrapped-chip">⏱ ${totalMinutes.toLocaleString('de-DE')} Minuten insgesamt</span><span class="wrapped-chip">💚 Jeder Song-Moment zählt</span>`},
      {kicker:'DEIN HÖRTYP',title:`${persona.emoji}<br>${persona.name}`,copy:persona.text,extra:`<span class="wrapped-chip">🔁 ${discoveryRate}% Entdeckerquote</span><span class="wrapped-chip">⏭ ${wrappedStats.skips||0}× übersprungen</span>`},
      {kicker:'DEINE LIEBLINGSZEIT',title:hrSum>0?`<span class="wrapped-number">${peakHour}</span> Uhr`:'Noch offen',copy:hrSum>0?`Du hörst am liebsten ${partOfDay(peakHour)} – die Spitze liegt zwischen ${peakHour}:00 und ${(peakHour+1)%24}:00 Uhr. Rosa Balken = dein Höhepunkt.`:'Sobald du Musik hörst, zeigt WAVE dir, zu welcher Tageszeit du am meisten Musik hörst.',extra:hrSum>0?wrappedBars(hrs,hrs.map((_,i)=>i%3===0?String(i):''),hrs.map((v,i)=>`${i}:00 – ${formatListenTime(v)}`),peakHour):'<div class="wrapped-empty">Noch keine Tageszeit-Daten.</div>'},
      {kicker:'DEIN LIEBLINGSTAG',title:wdSum>0?dayNames[peakWd]:'Noch offen',copy:wdSum>0?`${dayNames[peakWd]} ist dein Musiktag: ${formatListenTime(wdOrdered[peakWd])} Hörzeit. So verteilt sich deine Woche.`:'Deine Wochenverteilung erscheint, sobald Musik gelaufen ist.',extra:wdSum>0?wrappedBars(wdOrdered,['Mo','Di','Mi','Do','Fr','Sa','So'],dayNames.map((n,i)=>`${n} – ${formatListenTime(wdOrdered[i])}`),peakWd):'<div class="wrapped-empty">Noch keine Wochen-Daten.</div>'},
      {kicker:'DEINE SERIE',title:`<span class="wrapped-number">${streaks.current}</span> ${streaks.current===1?'Tag':'Tage'}`,copy:streaks.active?(streaks.current>0?`Du hörst seit ${streaks.current} ${streaks.current===1?'Tag':'Tagen'} in Folge Musik auf WAVE. Bleib dran!`:'Deine aktuelle Serie ist gerade unterbrochen – ein Song heute startet eine neue.'):'Höre an mehreren Tagen hintereinander Musik, um eine Serie aufzubauen.',extra:`<span class="wrapped-chip">🔥 Längste Serie: ${streaks.longest} ${streaks.longest===1?'Tag':'Tage'}</span><span class="wrapped-chip">📅 ${streaks.active} aktive ${streaks.active===1?'Tag':'Tage'}</span>${bestDay?`<span class="wrapped-chip">🏅 Stärkster Tag: ${new Date(bestDay[0]+'T12:00:00').toLocaleDateString('de-DE',{day:'numeric',month:'long'})} (${formatListenTime(bestDay[1])})</span>`:''}`},
      {kicker:'DEIN #1 TRACK',title:topTrack?escapeWrappedText(topTrack.title):'Noch offen',copy:topTrack?`${topTrack.artist} landet auf Platz eins – mit ${topTrack.playCount} Starts und ${formatListenTime(topTrack.listenSeconds)} Hörzeit. WAVE kombiniert beide Werte für dein Ranking.`:'Spiele ein paar Songs ab. Dein persönlicher Nummer-eins-Track erscheint hier.',extra:topTrack?`${topTrack.artwork?`<div class="wrapped-hero-art has-art"><img src="${topTrack.artwork}" alt="Cover: ${escapeWrappedText(topTrack.title)}"></div>`:''}<span class="wrapped-chip">🏆 ${topTrack.score.toFixed(0)} Ranking-Punkte</span><span class="wrapped-chip">▶ ${topTrack.playCount} Starts</span><span class="wrapped-chip">⏱ ${formatListenTime(topTrack.listenSeconds)}</span>`:'<span class="wrapped-chip">Dein Ranking wartet auf Daten</span>'},
      {kicker:'DEIN SOUNDTRACK-MENSCH',title:topArtist?escapeWrappedText(topArtist.artist):'Noch unbekannt',copy:topArtist?`${topArtist.artist} ist dein Top Artist: ${topArtist.plays} Songstarts und ${formatListenTime(topArtist.seconds)} gemeinsame Hörzeit. Auch hier zählen Plays und Zeit zusammen.`:'Wenn du Songs abspielst, erkennt WAVE auch deinen meistgehörten Artist.',extra:topArtist?`<span class="wrapped-chip">🎤 ${topArtist.plays} Songstarts</span><span class="wrapped-chip">⏱ ${formatListenTime(topArtist.seconds)} Hörzeit</span><span class="wrapped-chip">✨ ${topArtist.songs} Songs</span>`:''},
      {kicker:'DIE TRACKS IN DEINER ROTATION',title:'DEINE TOP 5.',copy:rankedTracks.length?'Das Ranking gewichtet Abspielhäufigkeit und Hörzeit gleich stark. Rechts siehst du Starts und Wiedergabezeit.':'Noch gibt es keine Top 5. Deine Rangliste wächst automatisch mit deiner Musik.',extra:rankedTracks.length?trackRows:'<div class="wrapped-empty">Deine Rangliste wird automatisch erstellt.</div>'},
      {kicker:'DIE ARTISTS DEINER PLAYLISTS',title:'DEINE TOP ARTISTS.',copy:rankedArtists.length?'Auch Artists werden nach einer Mischung aus Songstarts und gesamter Hörzeit ihrer Songs sortiert.':'Sobald du Musik hörst, füllt sich auch dein Artist-Ranking.',extra:rankedArtists.length?artistRows:'<div class="wrapped-empty">Dein Artist-Ranking wartet auf Daten.</div>'},
      {kicker:'FUN FACTS',title:'DEINE<br>ZAHLEN.',copy:'Ein paar Extras aus deiner WAVE-Statistik.',extra:`<div class="wrapped-stat-grid">
        <div class="wrapped-stat"><b>${formatListenTime(wrappedStats.longestSession||0)}</b><span>⏳ Längste Hör-Session</span></div>
        <div class="wrapped-stat" style="animation-delay:70ms"><b>${formatListenTime(avgPerDay)}</b><span>📆 Ø pro aktivem Tag</span></div>
        <div class="wrapped-stat" style="animation-delay:140ms"><b>${wrappedStats.skips||0}</b><span>⏭ Songs übersprungen</span></div>
        <div class="wrapped-stat" style="animation-delay:210ms"><b>${favorites.length}</b><span>💚 Favoriten</span></div>
        <div class="wrapped-stat" style="animation-delay:280ms"><b>≈ ${Math.round(totalSeconds/210)}</b><span>🎵 Songs à 3:30 Min</span></div>
        <div class="wrapped-stat" style="animation-delay:350ms"><b>${playlists.length}</b><span>📚 Playlists</span></div>
      </div>`},
      {kicker:'DEIN WAVE WRAPPED',title:'DANKE FÜRS<br>ZUHÖREN. 💚',copy:'Deine Musik bleibt deine Geschichte. Hör weiter, entdecke neue Tracks und schau später wieder vorbei.',extra:`<span class="wrapped-chip">🎶 ${uniquePlayed} Songs gehört</span><span class="wrapped-chip">▶ ${totalPlays} Songstarts</span><span class="wrapped-chip">⏱ ${formatListenTime(totalSeconds)} Hörzeit</span><div class="wrapped-tools"><button class="wrapped-btn primary" onclick="exportWrappedImage()">⬇ Als Bild speichern</button><button class="wrapped-btn" onclick="resetWrappedStats()">↺ Statistik zurücksetzen</button></div>`}
    ];

    wrappedSlideIndex = Math.min(wrappedSlideIndex, slides.length-1);
    wrappedSlideCount = slides.length;
    const slide = slides[wrappedSlideIndex];
    container.innerHTML = `<section class="wrapped-shell" aria-label="WAVE Wrapped Slideshow">
      <div class="wrapped-bg"></div><div class="wrapped-top"><div class="wrapped-brand">WAVE <span style="color:#a7ffc2">WRAPPED ${new Date().getFullYear()}</span></div><div style="display:flex;gap:8px;align-items:center"><button class="wrapped-count wrapped-auto ${wrappedAuto?'on':''}" onclick="toggleWrappedAuto()" title="Story-Modus (Taste A)">${wrappedAuto?'⏸ Auto':'▶ Auto'}</button><button class="wrapped-count" onclick="toggleWrappedFullscreen()" title="Wrapped im Vollbild anzeigen">⛶ Vollbild</button><div class="wrapped-count">${wrappedSlideIndex+1} / ${slides.length}</div></div></div>
      <div class="wrapped-progress">${slides.map((_,i)=>`<span class="${i<=wrappedSlideIndex?'active':''}"></span>`).join('')}</div>
      <div class="wrapped-slide" id="wrappedSlideContent"><div class="wrapped-kicker">${slide.kicker}</div><h2 class="wrapped-big">${slide.title}</h2><p class="wrapped-copy">${slide.copy}</p><div style="margin-top:22px">${slide.extra}</div></div>
      <div class="wrapped-actions"><button class="wrapped-btn" onclick="changeWrappedSlide(-1)" ${wrappedSlideIndex===0?'disabled':''}>← Zurück</button>
      <div class="wrapped-dots">${slides.map((_,i)=>`<button aria-label="Folie ${i+1}" class="${i===wrappedSlideIndex?'active':''}" onclick="goToWrappedSlide(${i})"></button>`).join('')}</div>
      <button class="wrapped-btn primary" onclick="changeWrappedSlide(1)">${wrappedSlideIndex===slides.length-1?'Nochmal ansehen':'Weiter →'}</button></div></section>
      <p style="max-width:1080px;margin:0 auto;color:var(--text-muted);font-size:12px;line-height:1.6;padding:0 4px">Deine Statistiken bleiben lokal in diesem Browser. Das Ranking kombiniert Abspielhäufigkeit (50 %) und Wiedergabezeit (50 %). Tageszeit-, Wochentags- und Serien-Statistiken werden ab dieser Version erfasst. Tastatur: ← → blättern, A = Story-Modus.</p>`;
  }


  let wrappedAuto = false, wrappedTimer = null, wrappedSlideCount = 12, wrappedLast = null;

  function wrappedBars(values, labels, titles, peakIdx) {
    const max = Math.max(1, ...values);
    return `<div class="wb-chart">${values.map((v, i) => `<div class="wb-col"><div class="wb-bar ${i === peakIdx && v > 0 ? 'peak' : ''}" style="height:${Math.max(2, v / max * 82)}%;animation-delay:${i * 25}ms" title="${titles[i]}"></div><div class="wb-lbl">${labels[i]}</div></div>`).join('')}</div>`;
  }

  function wrappedStreaks() {
    const keys = Object.keys(wrappedStats.days || {}).filter(k => wrappedStats.days[k] >= 30).sort();
    let longest = 0, run = 0, prev = null;
    keys.forEach(k => {
      const d = new Date(k + 'T12:00:00');
      run = prev && Math.round((d - prev) / 86400000) === 1 ? run + 1 : 1;
      longest = Math.max(longest, run);
      prev = d;
    });
    const set = new Set(keys);
    const d = new Date();
    if (!set.has(wrappedDayKey(d))) d.setDate(d.getDate() - 1);
    let current = 0;
    while (set.has(wrappedDayKey(d))) { current++; d.setDate(d.getDate() - 1); }
    return {current, longest, active: keys.length};
  }

  function wrappedPersona(totalPlays, topTrack) {
    const h = wrappedStats.hours, sum = h.reduce((a, b) => a + b, 0);
    if (totalPlays < 3 || sum < 60) {
      return {emoji:'🌱', name:'Frischer Neuling', text:'Noch ist es früh in deiner WAVE-Geschichte. Höre ein paar Songs, dann verraten wir dir, welcher Hörtyp du bist.'};
    }
    const share = idx => idx.reduce((a, i) => a + h[i], 0) / sum;
    const night = share([22,23,0,1,2,3,4]), morning = share([5,6,7,8,9]);
    const topShare = topTrack ? topTrack.playCount / totalPlays : 0;
    const skipRate = (wrappedStats.skips || 0) / totalPlays;
    const uniqueRate = Object.keys(wrappedStats.plays).length / totalPlays;
    if (topShare > 0.5 && totalPlays >= 5) return {emoji:'🔁', name:'Wiederholungstäter', text:`Mehr als die Hälfte deiner Starts gehört einem einzigen Song. Wenn etwas gut ist, darf es auch zehnmal laufen.`};
    if (night > 0.4) return {emoji:'🌙', name:'Nachteule', text:`${Math.round(night*100)}% deiner Hörzeit liegen zwischen 22 und 5 Uhr. Wenn die Welt schläft, läuft bei dir der Soundtrack.`};
    if (morning > 0.35) return {emoji:'🌅', name:'Frühaufsteher', text:`${Math.round(morning*100)}% deiner Musik hörst du zwischen 5 und 10 Uhr – der Tag beginnt bei dir mit Sound.`};
    if ((wrappedStats.longestSession || 0) >= 3600) return {emoji:'🏃', name:'Marathon-Hörer', text:`Deine längste Session dauerte ${formatListenTime(wrappedStats.longestSession)} am Stück. Du nimmst dir Zeit für Musik.`};
    if (skipRate > 0.5) return {emoji:'⏭', name:'Playlist-Jäger', text:'Du suchst den perfekten Song für den Moment und springst gern weiter, bis es passt.'};
    if (uniqueRate > 0.6 && totalPlays >= 5) return {emoji:'🧭', name:'Entdecker', text:'Du hörst viel Verschiedenes und wiederholst selten. Neugier ist dein Antrieb.'};
    return {emoji:'🎧', name:'Allrounder', text:'Du hörst ausgewogen: verschiedene Zeiten, verschiedene Songs, ohne feste Muster.'};
  }

  function rerenderWrapped() {
    const c = document.getElementById('dynamicContent');
    if (c && currentView === 'wrapped') { renderWrappedExperience(c); afterWrappedRender(); }
  }

  function stepWrapped(dir) {
    const n = wrappedSlideIndex + dir;
    if (n < 0 || n >= wrappedSlideCount) return;
    wrappedSlideIndex = n;
    rerenderWrapped();
  }

  function toggleWrappedAuto() {
    wrappedAuto = !wrappedAuto;
    if (wrappedAuto && wrappedSlideIndex >= wrappedSlideCount - 1) wrappedSlideIndex = 0;
    rerenderWrapped();
    showToast(wrappedAuto ? 'Story-Modus an – Wechsel alle 7 Sekunden' : 'Story-Modus aus');
  }

  function afterWrappedRender() {
    clearTimeout(wrappedTimer);
    if (wrappedAuto && currentView === 'wrapped') {
      wrappedTimer = setTimeout(() => {
        if (currentView !== 'wrapped') return;
        if (wrappedSlideIndex >= wrappedSlideCount - 1) { wrappedAuto = false; rerenderWrapped(); }
        else stepWrapped(1);
      }, 7000);
    }
    const shell = document.querySelector('.wrapped-shell');
    if (shell && !shell.dataset.bound) {
      shell.dataset.bound = '1';
      let sx = null;
      shell.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, {passive: true});
      shell.addEventListener('touchend', e => {
        if (sx === null) return;
        const dx = e.changedTouches[0].clientX - sx; sx = null;
        if (Math.abs(dx) > 50) stepWrapped(dx < 0 ? 1 : -1);
      });
    }
  }

  document.addEventListener('keydown', e => {
    if (currentView !== 'wrapped' || /INPUT|TEXTAREA/.test((e.target || {}).tagName || '')) return;
    if (document.getElementById('lyricsOverlay').classList.contains('open')) return;
    if (e.key === 'ArrowRight') stepWrapped(1);
    else if (e.key === 'ArrowLeft') stepWrapped(-1);
    else if (e.key.toLowerCase() === 'a') toggleWrappedAuto();
  });

  function resetWrappedStats() {
    if (!confirm('Wirklich alle Wrapped-Statistiken löschen? Das kann nicht rückgängig gemacht werden.')) return;
    wrappedStats = {plays:{}, trackSeconds:{}, seconds:0, lastPlayed:null, hours:Array(24).fill(0), weekdays:Array(7).fill(0), days:{}, meta:{}, skips:0, longestSession:0};
    sessionSeconds = 0;
    saveWrappedStats();
    wrappedSlideIndex = 0;
    wrappedAuto = false;
    rerenderWrapped();
    showToast('Wrapped-Statistik zurückgesetzt.');
  }

  function exportWrappedImage() {
    const d = wrappedLast;
    if (!d || !d.totalPlays) { showToast('Noch keine Daten zum Exportieren – höre zuerst ein paar Songs.'); return; }
    const W = 1080, H = 1920, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d');
    const bg = x.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#081b15'); bg.addColorStop(.55, '#10101b'); bg.addColorStop(1, '#1a0c22');
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    [[160,260,560,'rgba(30,215,96,.35)'],[930,1500,600,'rgba(139,92,246,.35)'],[900,300,380,'rgba(255,77,141,.25)']].forEach(([cx, cy, r, col]) => {
      const rg = x.createRadialGradient(cx, cy, 0, cx, cy, r);
      rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = rg; x.fillRect(0, 0, W, H);
    });
    const font = (w, px) => { x.font = `${w} ${px}px -apple-system, "Segoe UI", Roboto, Arial, sans-serif`; };
    const clip = (t, maxW) => { t = String(t); if (x.measureText(t).width <= maxW) return t; while (t.length > 1 && x.measureText(t + '…').width > maxW) t = t.slice(0, -1); return t + '…'; };
    x.textBaseline = 'alphabetic';
    x.fillStyle = '#a7ffc2'; font(900, 34); x.fillText('WAVE WRAPPED ' + new Date().getFullYear(), 80, 150);
    x.fillStyle = '#fff'; font(900, 96); x.fillText(clip(`${d.persona.emoji} ${d.persona.name}`, 920), 80, 330);
    x.fillStyle = '#ffffffb0'; font(800, 28); x.fillText('HÖRZEIT', 80, 470);
    const grad = x.createLinearGradient(80, 480, 700, 640);
    grad.addColorStop(0, '#fff'); grad.addColorStop(.5, '#a6ffc4'); grad.addColorStop(1, '#a78bfa');
    x.fillStyle = grad; font(900, 170); x.fillText(formatListenTime(d.totalSeconds), 80, 630);
    x.fillStyle = '#ffffffd0'; font(700, 36);
    x.fillText(`${d.totalPlays} Songstarts · ${d.uniquePlayed} verschiedene Songs`, 80, 710);
    x.fillText(`🔥 Serie: ${d.streaks.current} Tage · Rekord: ${d.streaks.longest} Tage`, 80, 765);
    x.fillStyle = '#a7ffc2'; font(900, 30); x.fillText('TOP SONGS', 80, 900);
    d.rankedTracks.slice(0, 5).forEach((t, i) => {
      const y = 975 + i * 112;
      x.fillStyle = '#b9ffcf'; font(900, 52); x.fillText(String(i + 1), 80, y);
      x.fillStyle = '#fff'; font(800, 44); x.fillText(clip(t.title, 800), 160, y - 8);
      x.fillStyle = '#ffffffa0'; font(600, 30); x.fillText(clip(`${t.artist} · ${t.playCount}× · ${formatListenTime(t.listenSeconds)}`, 800), 160, y + 32);
    });
    if (d.rankedArtists[0]) {
      x.fillStyle = '#a7ffc2'; font(900, 30); x.fillText('TOP ARTIST', 80, 1600);
      x.fillStyle = '#fff'; font(900, 76); x.fillText(clip(d.rankedArtists[0].artist, 920), 80, 1685);
    }
    x.fillStyle = '#ffffff70'; font(700, 26); x.fillText('Erstellt mit WAVE', 80, 1840);
    c.toBlob(blob => {
      if (!blob) { showToast('Bild konnte nicht erstellt werden.'); return; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'WAVE-Wrapped-' + new Date().getFullYear() + '.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      showToast('Wrapped-Bild gespeichert.');
    }, 'image/png');
  }

  function escapeWrappedText(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  }

  function changeWrappedSlide(direction) {
    const last = wrappedSlideCount - 1;
    wrappedSlideIndex = direction > 0 ? (wrappedSlideIndex >= last ? 0 : wrappedSlideIndex + 1) : Math.max(0, wrappedSlideIndex - 1);
    rerenderWrapped();
  }

  function goToWrappedSlide(index) {
    wrappedSlideIndex = Math.max(0, Math.min(wrappedSlideCount - 1, Number(index) || 0));
    rerenderWrapped();
  }


  // WAVE AI DJ Studio: local audio analysis and automatic, volume-safe fade transitions.
  let djModeEnabled = localStorage.getItem('wave_dj_enabled') === 'true';
  let djTransitionWindow = Math.max(8, Math.min(24, Number(localStorage.getItem('wave_dj_window') || 16)));
  let djSetlist = [];
  try { const saved = JSON.parse(localStorage.getItem('wave_dj_setlist') || '[]'); djSetlist = Array.isArray(saved) ? saved.filter(id => typeof id === 'string') : []; } catch (_) { djSetlist = []; }
  let djAnalysisCache = {};
  try { djAnalysisCache = JSON.parse(localStorage.getItem('wave_dj_analysis') || '{}') || {}; } catch (_) { djAnalysisCache = {}; }
  let djTransitioning = false, djAnalysisBusy = false, djNoNextNotified = false;
  function djLocalTracks() { return tracks.filter(track => track.audioUrl && !track.isFreeCatalogTrack); }
  function saveDjState() {
    try { localStorage.setItem('wave_dj_enabled', String(djModeEnabled)); localStorage.setItem('wave_dj_window', String(djTransitionWindow)); localStorage.setItem('wave_dj_setlist', JSON.stringify(djSetlist)); localStorage.setItem('wave_dj_analysis', JSON.stringify(djAnalysisCache)); }
    catch (_) { showToast('DJ-Einstellungen konnten nicht gespeichert werden.'); }
  }
  function setDjEnabled(enabled) { djModeEnabled=Boolean(enabled); saveDjState(); renderView(); showToast(djModeEnabled?'AI DJ aktiviert · automatische Übergänge bereit':'AI DJ deaktiviert'); if(djModeEnabled&&!djSetlist.length) setTimeout(buildDjSet,120); }
  function setDjTransitionWindow(value) { djTransitionWindow=Math.max(8,Math.min(24,Number(value)||16)); saveDjState(); const label=document.getElementById('djWindowValue'); if(label) label.textContent=djTransitionWindow+' s'; }
  function djTrackScore(from,to) {
    const a=djAnalysisCache[from.id]||{}, b=djAnalysisCache[to.id]||{}; let score=0;
    if(a.bpm&&b.bpm) score+=Math.abs(a.bpm-b.bpm)*1.25; else score+=18;
    if(Number.isFinite(a.energy)&&Number.isFinite(b.energy)) score+=Math.abs(a.energy-b.energy)*90;
    if(from.artist&&to.artist&&from.artist.toLowerCase()===to.artist.toLowerCase()) score-=8;
    const words=v=>String(v||'').toLowerCase().split(/[^a-z0-9äöüß]+/).filter(x=>x.length>3);
    const aa=new Set([...(from.keywords||[]),...words(from.title),...words(from.album)]), bb=[...(to.keywords||[]),...words(to.title),...words(to.album)];
    let overlap=0; bb.forEach(word=>{if(aa.has(word))overlap++;}); return score-Math.min(8,overlap*2);
  }
  async function analyzeDjTrack(track) {
    if(djAnalysisCache[track.id]?.bpm && djAnalysisCache[track.id]?.waveform?.length) return djAnalysisCache[track.id];
    if(!track.audioUrl||track.isFreeCatalogTrack) return null;
    const Ctx=window.AudioContext||window.webkitAudioContext; if(!Ctx) return null;
    let ctx;
    try {
      ctx=new Ctx(); const response=await fetch(track.audioUrl); if(!response.ok) throw new Error('Audio nicht lesbar');
      const buffer=await ctx.decodeAudioData(await response.arrayBuffer()), channel=buffer.getChannelData(0), frameSize=1024, frameRate=buffer.sampleRate/frameSize;
      const frames=Math.min(Math.floor(channel.length/frameSize),Math.floor(frameRate*45)), env=new Float32Array(frames);
      let prev=0, energy=0;
      for(let f=0;f<frames;f++){let sum=0,start=f*frameSize;for(let j=0;j<frameSize;j++){const v=channel[start+j]||0;sum+=v*v;}const rms=Math.sqrt(sum/frameSize);energy+=rms;env[f]=Math.max(0,rms-prev);prev=rms;}
      let mean=0;for(let i=0;i<frames;i++)mean+=env[i];mean/=Math.max(1,frames);for(let i=0;i<frames;i++)env[i]-=mean;
      let bestLag=0,best=-Infinity;const min=Math.max(1,Math.floor(frameRate*60/180)),max=Math.max(min+1,Math.ceil(frameRate*60/70));
      for(let lag=min;lag<=max;lag++){let score=0;for(let i=lag;i<frames;i++)score+=env[i]*env[i-lag];if(score>best){best=score;bestLag=lag;}}
      const raw=bestLag?Math.round(frameRate*60/bestLag*10)/10:null;
      const waveform=[],buckets=64,bucketSize=Math.max(1,Math.floor(channel.length/buckets));
      for(let bucket=0;bucket<buckets;bucket++){let square=0,count=0;const start=bucket*bucketSize,end=Math.min(channel.length,start+bucketSize),step=Math.max(1,Math.floor((end-start)/220));for(let i=start;i<end;i+=step){const sample=channel[i]||0;square+=sample*sample;count++;}waveform.push(count?Math.sqrt(square/count):0);}
      const peak=Math.max(0.0001,...waveform),normalizedWaveform=waveform.map(v=>Math.max(0.04,Math.min(1,v/peak)));
      const result={bpm:raw&&raw>=70&&raw<=180?raw:null,energy:energy/Math.max(1,frames),duration:buffer.duration,waveform:normalizedWaveform,analyzedAt:Date.now()};
      djAnalysisCache[track.id]=result;track.djBpm=result.bpm;saveDjState();return result;
    } catch(error){console.warn('WAVE DJ analysis skipped:',track.title,error);return null;}
    finally{if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{});}
  }
  async function buildDjSet() {
    if(djAnalysisBusy)return;const pool=djLocalTracks();if(pool.length<2){showToast('Für einen DJ-Mix brauchst du mindestens zwei lokal verfügbare Songs.');return;}
    djAnalysisBusy=true;const button=document.getElementById('djBuildBtn');if(button){button.disabled=true;button.textContent='Analysiere Songs …';}
    try{
      for(let i=0;i<pool.length;i++){await analyzeDjTrack(pool[i]);if(button)button.textContent='Analysiere '+(i+1)+' / '+pool.length;}
      let current=pool.find(t=>t.id===tracks[currentTrackIndex]?.id)||pool[0];const remaining=pool.filter(t=>t.id!==current.id),ordered=[];
      while(remaining.length){remaining.sort((a,b)=>djTrackScore(current,a)-djTrackScore(current,b));const next=remaining.shift();ordered.push(next.id);current=next;}
      djSetlist=ordered;djNoNextNotified=false;saveDjState();renderView();showToast('Smart DJ Set erstellt · '+ordered.length+' passende Übergänge geplant');
    } finally {djAnalysisBusy=false;const b=document.getElementById('djBuildBtn');if(b){b.disabled=false;b.textContent='✦ Smart DJ Set erstellen';}}
  }
  function getNextDjTrack() {
    while(djSetlist.length){const id=djSetlist.shift(),found=tracks.find(t=>t.id===id&&t.audioUrl&&!t.isFreeCatalogTrack);if(found&&found.id!==tracks[currentTrackIndex]?.id){saveDjState();return found;}}
    const current=tracks[currentTrackIndex], candidates=djLocalTracks().filter(t=>t.id!==current?.id);candidates.sort((a,b)=>djTrackScore(current||{},a)-djTrackScore(current||{},b));return candidates[0]||null;
  }

  const djIncomingAudio = new Audio();
  djIncomingAudio.crossOrigin = 'anonymous'; djIncomingAudio.preload = 'auto';
  let djIncomingSource = null, djCrossfadeValue = 0, djCrossfadeOverride = false, djActiveNextTrack = null;
  function connectDjIncomingDeck() {
    if (djIncomingSource) return true;
    if (!ensureVocalProcessing() || !vocalAudioContext || !loudnessAnalyser) return false;
    try { djIncomingSource = vocalAudioContext.createMediaElementSource(djIncomingAudio); djIncomingSource.connect(loudnessAnalyser); return true; }
    catch (error) { console.warn('WAVE second DJ deck could not join audio graph:', error); return false; }
  }
  function djApplyCrossfade(progress, baseVolume) {
    const p=Math.max(0,Math.min(1,progress)), angle=p*Math.PI/2; djCrossfadeValue=p;
    audio.volume=Math.max(0,Math.min(1,baseVolume*Math.cos(angle)));
    djIncomingAudio.volume=Math.max(0,Math.min(1,baseVolume*Math.sin(angle)));
    const slider=document.getElementById('djCrossfader'); if(slider&&!djCrossfadeOverride)slider.value=Math.round(p*100);
    const label=document.getElementById('djMixPercent'); if(label)label.textContent=Math.round(p*100)+'% DECK B';
  }
  function setDjCrossfader(value) {
    if(!djTransitioning)return; djCrossfadeOverride=true;
    const base=Math.max(0,Math.min(1,Number(localStorage.getItem('wave_volume')??0.85)));
    djApplyCrossfade(Number(value)/100,base);
  }
  function djWaitForBarBoundary() {
    const bpm=Number(djAnalysisCache[tracks[currentTrackIndex]?.id]?.bpm)*(Number(audio.playbackRate)||1);
    if(!bpm||bpm<50||bpm>220)return Promise.resolve();
    const bar=240/bpm, remainder=audio.currentTime%bar, wait=remainder<0.08?0:bar-remainder, remaining=audio.duration-audio.currentTime;
    if(wait>0.08&&wait<1.6&&remaining>wait+7)return new Promise(resolve=>setTimeout(resolve,wait*1000));
    return Promise.resolve();
  }
  async function startDjTransition(force=false) {
    if(!djModeEnabled||djTransitioning||!isPlaying||!audio.src)return;
    const remaining=Number.isFinite(audio.duration)?audio.duration-audio.currentTime:Infinity;
    if(!force&&remaining>djTransitionWindow)return;
    const next=getNextDjTrack();
    if(!next){if(!djNoNextNotified){showToast('Keine weiteren lokalen Songs für den DJ-Mix gefunden.');djNoNextNotified=true;}return;}
    djTransitioning=true;djCrossfadeOverride=false;djActiveNextTrack=next;
    const base=Math.max(0,Math.min(1,Number(localStorage.getItem('wave_volume')??0.85)));
    const fadeMs=Math.max(3000,Math.min(14000,(djTransitionWindow-2)*850,Math.max(3000,(remaining-0.8)*1000)));
    const current=tracks[currentTrackIndex], currentAnalysis=current?djAnalysisCache[current.id]:null;
    let nextAnalysis=djAnalysisCache[next.id];
    try {
      if(!nextAnalysis?.bpm)nextAnalysis=await analyzeDjTrack(next);
      await djWaitForBarBoundary();
      connectDjIncomingDeck();
      if(vocalAudioContext?.state==='suspended')await vocalAudioContext.resume();
      djIncomingAudio.pause();djIncomingAudio.src=next.audioUrl;djIncomingAudio.playbackRate=1;
      const bpmA=Number(currentAnalysis?.bpm)*(Number(audio.playbackRate)||1),bpmB=Number(nextAnalysis?.bpm);
      if(bpmA&&bpmB)djIncomingAudio.playbackRate=Math.max(0.90,Math.min(1.10,bpmA/bpmB));
      if('preservesPitch'in djIncomingAudio)djIncomingAudio.preservesPitch=true;
      if('webkitPreservesPitch'in djIncomingAudio)djIncomingAudio.webkitPreservesPitch=true;
      djIncomingAudio.volume=0;
      await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(new Error('Der nächste Song konnte nicht geladen werden.')),12000);
        const ready=()=>{clearTimeout(timer);djIncomingAudio.removeEventListener('canplay',ready);resolve();};
        djIncomingAudio.addEventListener('canplay',ready,{once:true});
        djIncomingAudio.addEventListener('error',()=>{clearTimeout(timer);reject(new Error('Audiodatei nicht lesbar.'));},{once:true});
        djIncomingAudio.load();if(djIncomingAudio.readyState>=3)ready();
      });
      await djIncomingAudio.play();
      const crossfader=document.getElementById('djCrossfader');if(crossfader)crossfader.disabled=false;
      showToast('Beatmatch-Crossfade zu „'+next.title+'“');
      const started=performance.now();
      await new Promise(resolve=>{
        const frame=now=>{const p=Math.min(1,(now-started)/fadeMs);if(!djCrossfadeOverride)djApplyCrossfade(p,base);if(p<1)requestAnimationFrame(frame);else resolve();};
        requestAnimationFrame(frame);
      });
      const position=djIncomingAudio.currentTime,rate=djIncomingAudio.playbackRate,nextIndex=tracks.findIndex(t=>t.id===next.id);
      if(nextIndex<0)throw new Error('Der nächste Song ist nicht mehr in der Bibliothek.');
      currentTrackIndex=nextIndex;
      audio.pause();audio.volume=0;audio.src=next.audioUrl;
      await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(new Error('Deck-Wechsel hat zu lange gedauert.')),8000);
        const ready=()=>{clearTimeout(timer);audio.removeEventListener('loadedmetadata',ready);resolve();};
        audio.addEventListener('loadedmetadata',ready,{once:true});audio.load();if(audio.readyState>=1)ready();
      });
      audio.currentTime=Math.min(position,Math.max(0,audio.duration-0.2));audio.playbackRate=rate;
      if('preservesPitch'in audio)audio.preservesPitch=true;if('webkitPreservesPitch'in audio)audio.webkitPreservesPitch=true;
      if(vocalAudioContext?.state==='suspended')await vocalAudioContext.resume();
      await audio.play();recordPlay(next);djIncomingAudio.volume=base;
      await new Promise(resolve=>{
        const startedAt=performance.now(),duration=260;
        const frame=now=>{const p=Math.min(1,(now-startedAt)/duration);audio.volume=base*p;djIncomingAudio.volume=base*(1-p);if(p<1)requestAnimationFrame(frame);else resolve();};
        requestAnimationFrame(frame);
      });
      djIncomingAudio.pause();djIncomingAudio.removeAttribute('src');djIncomingAudio.load();
      audio.volume=base;djCrossfadeValue=0;djCrossfadeOverride=false;djActiveNextTrack=null;isPlaying=true;
      const finishedSlider=document.getElementById('djCrossfader');if(finishedSlider)finishedSlider.disabled=true;
      saveDjState();updatePlayerUI();renderView();
    } catch(error) {
      console.warn('WAVE DJ crossfade failed:',error);djIncomingAudio.pause();djIncomingAudio.removeAttribute('src');djIncomingAudio.load();
      audio.volume=base;djIncomingAudio.volume=0;djCrossfadeOverride=false;djActiveNextTrack=null;
      const failedSlider=document.getElementById('djCrossfader');if(failedSlider)failedSlider.disabled=true;
      if(audio.paused&&audio.src)audio.play().then(()=>{isPlaying=true;updatePlayerUI();}).catch(()=>{});
      showToast('Crossfade nicht möglich: '+(error.message||'Audio konnte nicht geladen werden.'));
    } finally {djTransitioning=false;if(currentView==='dj')renderView();}
  }
  djIncomingAudio.addEventListener('error',()=>{if(djTransitioning)console.warn('WAVE incoming DJ deck error',djIncomingAudio.error);});
  audio.addEventListener('timeupdate',()=>{if(djModeEnabled&&isPlaying&&Number.isFinite(audio.duration)&&audio.duration>0&&audio.duration-audio.currentTime<=djTransitionWindow)startDjTransition(false);});
  function djWaveMarkup(track) {
    const bars=djAnalysisCache[track?.id]?.waveform||[];
    return '<div class="dj-wave" aria-label="Audio waveform">'+Array.from({length:64},(_,i)=>'<i style="height:'+Math.max(4,Math.round((bars[i]||0.08)*42))+'px"></i>').join('')+'</div>';
  }
  function renderDjView() {
    const current=tracks[currentTrackIndex],next=djActiveNextTrack||djSetlist.map(id=>tracks.find(t=>t.id===id)).find(Boolean);
    const ca=current?djAnalysisCache[current.id]:null,na=next?djAnalysisCache[next.id]:null,count=djLocalTracks().length;
    const status=djTransitioning?'LIVE MIXING':djModeEnabled?'AUTO DJ ON':'STANDBY';
    const currentTitle=current?escapeWrappedText(current.title):'Kein Deck geladen',currentArtist=current?escapeWrappedText(current.artist):'Wähle einen Song aus deiner Bibliothek';
    const nextTitle=next?escapeWrappedText(next.title):'Nächster Track wartet',nextArtist=next?escapeWrappedText(next.artist):'Erstelle zuerst ein Smart DJ Set';
    const bpmA=ca?.bpm?Math.round(ca.bpm*(audio.playbackRate||1)):'—',bpmB=na?.bpm?Math.round(na.bpm):'—';
    const list=djSetlist.map((id,i)=>{const t=tracks.find(x=>x.id===id);if(!t)return '';const a=djAnalysisCache[id];return '<div class="dj-set-item"><div class="dj-set-index">'+String(i+1).padStart(2,'0')+'</div><div class="dj-set-info"><b>'+escapeWrappedText(t.title)+'</b><small>'+escapeWrappedText(t.artist)+(a?.bpm?' · '+a.bpm+' BPM':'')+'</small></div><span class="dj-deck-state">QUEUED</span></div>';}).join('');
    return `<section class="dj-console"><div class="dj-console-head"><div><div class="dj-console-brand">W A V E &nbsp; / &nbsp; PERFORMANCE MODE</div><h2>DJ Studio<span style="color:#a78bfa">.</span></h2><p class="dj-console-sub">Zwei Decks. Ein Flow. WAVE analysiert deine lokalen Tracks und mixt sie mit Tempoanpassung und überlappenden Equal-Power-Übergängen ineinander.</p><div class="dj-console-actions"><span class="dj-engine-pill ${djModeEnabled?'on':''}"><i class="dj-engine-dot"></i>${status}</span><button class="btn-primary" onclick="setDjEnabled(!djModeEnabled)">${djModeEnabled?'DJ Mode stoppen':'▶ Auto DJ starten'}</button><button class="btn-secondary" id="djBuildBtn" onclick="buildDjSet()">✦ Smart Set generieren</button></div></div><div style="font-size:66px;filter:drop-shadow(0 0 28px #8b5cf688)">🎚️</div></div></section>
    <div class="dj-deck-grid"><article class="dj-deck"><div class="dj-deck-top"><span class="dj-deck-tag">DECK A / ON AIR</span><span class="dj-deck-state">${current?'PLAYING':'EMPTY'}</span></div><div class="dj-deck-art"><div class="dj-vinyl"></div></div><div class="dj-deck-title">${currentTitle}</div><div class="dj-deck-artist">${currentArtist}</div><div class="dj-deck-metrics"><div class="dj-metric"><small>DETECTED BPM</small><b>${bpmA}</b></div><div class="dj-metric"><small>TRACK LENGTH</small><b>${current&&Number.isFinite(audio.duration)?formatTime(audio.duration):'—'}</b></div></div>${djWaveMarkup(current||{})}<div class="dj-deck-foot"><span>MAIN OUTPUT</span><span>${current&&Number.isFinite(audio.currentTime)?formatTime(audio.currentTime):'0:00'} / ${current&&Number.isFinite(audio.duration)?formatTime(audio.duration):'0:00'}</span></div></article>
    <article class="dj-deck deck-b"><div class="dj-deck-top"><span class="dj-deck-tag">DECK B / NEXT IN MIX</span><span class="dj-deck-state">${djTransitioning?'CROSSFADING':next?'READY':'STANDBY'}</span></div><div class="dj-deck-art"><div class="dj-vinyl"></div></div><div class="dj-deck-title">${nextTitle}</div><div class="dj-deck-artist">${nextArtist}</div><div class="dj-deck-metrics"><div class="dj-metric"><small>DETECTED BPM</small><b>${bpmB}</b></div><div class="dj-metric"><small>TEMPO MATCH</small><b>${ca?.bpm&&na?.bpm?Math.round(Math.max(.9,Math.min(1.1,(ca.bpm*(audio.playbackRate||1))/na.bpm))*100)+'%':'AUTO'}</b></div></div>${djWaveMarkup(next||{})}<div class="dj-deck-foot"><span>INCOMING DECK</span><span>${djTransitioning?Math.round(djCrossfadeValue*100)+'% MIXED':'WAITING'}</span></div></article></div>
    <section class="dj-mixer"><div class="dj-mixer-head"><div><div class="dj-mixer-title">MASTER MIXER / CROSSFADER</div><div class="dj-mixer-sub">Der Crossfader zeigt den laufenden Übergang zwischen Deck A und Deck B.</div></div><span class="dj-engine-pill ${djTransitioning?'on':''}">${djTransitioning?'BLENDING':'AUTO MIX READY'}</span></div><div class="dj-crossfader-wrap"><div class="dj-crossfader-labels"><span>DECK A</span><span>DECK B</span></div><input id="djCrossfader" class="dj-crossfader" type="range" min="0" max="100" value="${Math.round(djCrossfadeValue*100)}" oninput="setDjCrossfader(this.value)" disabled><div class="dj-mix-readout" id="djMixPercent">${Math.round(djCrossfadeValue*100)}% DECK B</div></div><div class="dj-mixer-footer"><span>Equal-power blend · beat-aware start · pitch-preserving tempo match</span><span>${djTransitioning?'LIVE TRANSITION':'AUTOMATIC'}</span></div><div class="dj-setting-row"><label>Mix-Startfenster <input type="range" min="8" max="24" step="1" value="${djTransitionWindow}" oninput="setDjTransitionWindow(this.value)"><b id="djWindowValue">${djTransitionWindow}s</b></label><span class="dj-note">Längere Fenster geben WAVE mehr Zeit für einen längeren Mix.</span></div></section>
    <section class="dj-set-panel"><div class="dj-set-heading"><div><small>YOUR NEXT SESSION</small><h3>Smart DJ Setlist</h3></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn-secondary" onclick="clearDjSet()">Setlist leeren</button><button class="btn-secondary" onclick="switchView('library')">Bibliothek</button></div></div>${list||'<div class="dj-empty" style="margin-top:14px">Deine Setlist ist noch leer.<br>Erstelle ein Smart Set, um passende Tracks zu sortieren und automatisch zu mixen.</div>'}</section>
    <p class="dj-note">Die BPM-Erkennung und Taktposition sind Schätzungen aus dem Audiosignal. Das Beatmatching passt das Tempo innerhalb von ±10 % an und erhält nach Möglichkeit die Tonhöhe. Nicht jeder Song hat einen klaren Beat oder einen passenden musikalischen Einstieg; bei solchen Tracks kann WAVE keinen perfekten Club-Mix garantieren.</p>`;
  }

  function renderView() {
    const container = document.getElementById('dynamicContent');
    const heading = document.getElementById('viewHeading');
    const loadedCount = tracks.filter(t => t.audioUrl).length;
    const sortControl = document.getElementById('sortControl');
    if (sortControl) sortControl.hidden = !['search', 'library', 'favorites', 'playlist'].includes(currentView);

    if (currentView === 'home') {
      heading.textContent = wt('home');
      const filtered = getFilteredTracks(tracks);
      container.innerHTML = `
        <div class="hero-banner">
          <div class="hero-info">
            <h2>Deine Musik, an einem Ort</h2>
            <p>${loadedCount} von ${tracks.length} Titeln sind lokal abspielbereit.</p>
          </div>
          <button class="btn-primary" onclick="openMp3Picker()">＋ Musik hinzufügen</button>
        </div>


        <div class="section-header">
          <h3>${wt('homeSongs')}</h3>
          <button class="btn-secondary" onclick="switchView('library')">Alle Titel ansehen</button>
        </div>
        <div class="cards-grid">
          ${filtered.slice(0, 6).map(t => {
            const isCurrent = tracks[currentTrackIndex]?.id === t.id && isPlaying;
            return `
              <div class="album-card ${isCurrent ? 'playing' : ''}" data-wave-play="${escapeWrappedText(t.id)}">
                <div class="cover-wrapper">
                  <div class="cover-art" style="background:${t.gradient};">${artworkMarkup(t, '')}</div>
                  <button class="card-play-btn" type="button" aria-label="Song abspielen" title="Song abspielen" data-wave-play="${escapeWrappedText(t.id)}">
                    ${isCurrent
                      ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="#000"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>'
                      : '<svg width="20" height="20" viewBox="0 0 24 24" fill="#000"><path d="M8 5v14l11-7z"/></svg>'}
                  </button>
                </div>
                <div class="card-title">${escapeWrappedText(t.title)}</div>
                <div class="card-artist">${escapeWrappedText(t.artist)}</div>
                <span class="status-badge ${t.audioUrl ? 'ready' : ''}">
                  ${t.audioUrl ? '● Bereit zum Abspielen' : '○ MP3 auswählen'}
                </span>
              </div>
            `;
          }).join('')}
        </div>


      `;
    } else if (currentView === 'dj') {
      heading.textContent = wt('dj');
      container.innerHTML = renderDjView();
    } else if (currentView === 'freeMusic') {
      heading.textContent = wt('freeMusic');
      container.innerHTML = renderFreeMusicView();
      if (!freeMusicResults.length && !freeMusicLoading) searchFreeMusic('');
    } else if (currentView === 'search') {
      heading.textContent = 'Suche';
      const filtered = getFilteredTracks(tracks);
      container.innerHTML = renderTrackTable(filtered);
    } else if (currentView === 'library') {
      heading.textContent = 'Deine Bibliothek';
      const filtered = getFilteredTracks(tracks);
      container.innerHTML = renderTrackTable(filtered);
    } else if (currentView === 'favorites') {
      heading.textContent = 'Deine Favoriten';
      const favTracks = getFilteredTracks(tracks.filter(t => favorites.includes(t.id)));
      container.innerHTML = renderTrackTable(favTracks);
    } else if (currentView === 'queue') {
      heading.textContent = 'Deine Warteschlange';
      container.innerHTML = renderQueueView();
    } else if (currentView === 'history') {
      heading.textContent = 'Zuletzt gehört';
      container.innerHTML = renderHistoryView();
    } else if (currentView === 'wrapped') {
      heading.textContent = 'Dein WAVE Wrapped'; setTimeout(afterWrappedRender, 0);
      renderWrappedExperience(container);
    } else if (currentView === 'settings') {
      heading.textContent = wt('settings');
      renderSettingsView(container);
    } else if (currentView === 'playlist') {
      const pl = playlists.find(p => p.id === activePlaylistId);
      if (!pl) return switchView('home');
      heading.textContent = `Playlist: ${pl.name}`;
      const plTracks = getFilteredTracks(tracks.filter(t => pl.trackIds.includes(t.id)));
      container.innerHTML = renderTrackTable(plTracks, pl.id);
    }
  }

  // WAVE 3.0 queue and listening history
  function enqueueTrack(id, event) {
    if (event) event.stopPropagation();
    if (!tracks.some(t=>t.id===id)) return;
    playQueue.push(id);
    persistPlayQueue();
    showToast(`Zur Warteschlange hinzugefügt · ${playQueue.length} Titel warten`);
    renderQueueIfVisible();
  }
  function playNextInQueue(id,event) {
    if(event) event.stopPropagation();
    if(!tracks.some(t=>t.id===id)) return;
    playQueue.unshift(id); persistPlayQueue(); showToast('Wird als Nächstes abgespielt'); renderQueueIfVisible();
  }
  function removeQueueItem(index) { playQueue.splice(index,1); persistPlayQueue(); renderQueueIfVisible(); }
  function moveQueueItem(index,delta) { const to=index+delta; if(to<0||to>=playQueue.length)return; const [item]=playQueue.splice(index,1); playQueue.splice(to,0,item); persistPlayQueue(); renderQueueIfVisible(); }
  function clearQueue() { playQueue=[]; persistPlayQueue(); renderQueueIfVisible(); showToast('Warteschlange geleert'); }
  function renderQueueIfVisible(){ if(currentView==='queue') renderView(); }
  function renderQueueView(){
    const rows=playQueue.map((id,i)=>{const t=tracks.find(x=>x.id===id);if(!t)return '';return `<div class="queue-item"><div class="queue-index">${i+1}</div><div class="queue-track"><b>${escapeWrappedText(t.title)}</b><small>${escapeWrappedText(t.artist)}</small></div><div class="queue-actions"><button class="v3-action move-btn" onclick="moveQueueItem(${i},-1)" title="Nach oben">↑</button><button class="v3-action move-btn" onclick="moveQueueItem(${i},1)" title="Nach unten">↓</button><button class="v3-action" onclick="playNextInQueue('${t.id}',event)" title="Als Nächstes">▶</button><button class="v3-action" onclick="removeQueueItem(${i})" title="Entfernen">×</button></div></div>`}).join('');
    return `<section class="queue-panel"><div class="queue-head"><div><span class="wave-v3-tag">▶ PLAY NEXT</span><h2 style="margin-top:12px">${playQueue.length} ${playQueue.length===1?'Song':'Songs'} in der Warteschlange</h2><p style="color:#9ba8b7;font-size:13px;margin-top:5px">Die Titel werden nach dem aktuellen Song abgespielt.</p></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="v3-action" onclick="switchView('library')">＋ Songs finden</button><button class="v3-action" onclick="clearQueue()" ${playQueue.length?'':'disabled'}>Leeren</button></div></div>${rows?`<div class="queue-list">${rows}</div>`:'<div class="queue-empty"><div style="font-size:34px;margin-bottom:10px">♫</div><b>Deine Warteschlange ist noch leer</b><p style="margin-top:7px">Füge Songs über das ＋ in deiner Songliste hinzu.</p></div>'}</section><div class="history-grid"><div class="history-card"><span>AKTUELLER TITEL</span><strong>${escapeWrappedText(tracks[currentTrackIndex]?.title||'Noch nichts läuft')}</strong><span>${escapeWrappedText(tracks[currentTrackIndex]?.artist||'Wähle einen Song')}</span></div><div class="history-card"><span>WIEDERGABEMODUS</span><strong>${isShuffle?'Zufall':'Reihenfolge'}</strong><span>${repeatMode===2?'Einzelnen Song wiederholen':repeatMode===1?'Warteschlange wiederholen':'Wiederholung aus'}</span></div></div>`;
  }
  function renderHistoryView(){
    const rows=playHistory.map((h,i)=>{const t=tracks.find(x=>x.id===h.id);return `<div class="queue-item"><div class="queue-index">${i+1}</div><div class="queue-track"><b>${escapeWrappedText(h.title||t?.title||'Unbekannter Song')}</b><small>${escapeWrappedText(h.artist||t?.artist||'Unbekannter Artist')} · ${new Date(h.at).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'})}</small></div><div class="queue-actions">${t?`<button class="v3-action" onclick="playTrackById('${t.id}')">▶</button><button class="v3-action" onclick="enqueueTrack('${t.id}',event)">＋</button>`:''}</div></div>`}).join('');
    return `<section class="queue-panel"><div class="queue-head"><div><span class="wave-v3-tag">YOUR RECENT SOUND</span><h2 style="margin-top:12px">Deine letzten 40 Wiedergaben</h2><p style="color:#9ba8b7;font-size:13px;margin-top:5px">Lokal auf diesem Gerät gespeichert.</p></div><button class="v3-action" onclick="clearPlayHistory()">Verlauf löschen</button></div>${rows?`<div class="queue-list">${rows}</div>`:'<div class="queue-empty">Hier erscheinen Songs, sobald du sie abspielst.</div>'}</section>`;
  }
  function clearPlayHistory(){if(!confirm('Möchtest du deinen Wiedergabeverlauf wirklich löschen?'))return;playHistory=[];localStorage.removeItem('wave_play_history');renderView();showToast('Wiedergabeverlauf gelöscht');}

  // Playlist Modals
  function openPlaylistModal() {
    document.getElementById('newPlaylistName').value = '';
    document.getElementById('playlistModal').classList.add('open');
  }

  function closePlaylistModal() {
    document.getElementById('playlistModal').classList.remove('open');
  }

  function createPlaylist() {
    const name = document.getElementById('newPlaylistName').value.trim();
    if (!name) return;
    const newPl = { id: 'pl-' + Date.now(), name, trackIds: [] };
    playlists.push(newPl);
    localStorage.setItem('wave_playlists', JSON.stringify(playlists));
    closePlaylistModal();
    renderSidebarPlaylists();
    switchView('playlist', newPl.id);
    showToast(`Playlist "${name}" erstellt`);
  }

  function openAddModal(trackId) {
    trackToAddToPlaylist = trackId;
    const choices = document.getElementById('playlistChoices');
    choices.innerHTML = playlists.map(pl => `
      <button class="btn-secondary" style="text-align:left;" onclick="addTrackToPlaylist('${pl.id}')">
        + ${escapeWrappedText(pl.name)} (${pl.trackIds.length} Songs)
      </button>
    `).join('');
    document.getElementById('addToPlaylistModal').classList.add('open');
  }

  function closeAddModal() {
    document.getElementById('addToPlaylistModal').classList.remove('open');
  }

  function addTrackToPlaylist(playlistId) {
    const pl = playlists.find(p => p.id === playlistId);
    if (pl && trackToAddToPlaylist) {
      if (!pl.trackIds.includes(trackToAddToPlaylist)) {
        pl.trackIds.push(trackToAddToPlaylist);
        localStorage.setItem('wave_playlists', JSON.stringify(playlists));
        showToast(`Zu "${pl.name}" hinzugefügt`);
      } else {
        showToast('Song ist bereits in dieser Playlist');
      }
    }
    closeAddModal();
    renderView();
  }

  function removeFromPlaylist(playlistId, trackId) {
    const pl = playlists.find(p => p.id === playlistId);
    if (pl) {
      pl.trackIds = pl.trackIds.filter(id => id !== trackId);
      localStorage.setItem('wave_playlists', JSON.stringify(playlists));
      showToast('Aus Playlist entfernt');
      renderView();
    }
  }

  function showToast(msg) {
    const toast = document.getElementById('toast');
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(window._toastTimer);
    window._toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
  }

  // WAVE 3.0 utilities: sleep timer, portable backup import/export and global playback shortcuts.
  let waveSleepTimer = null;
  function openBackupPicker(){const i=document.getElementById('backupInput');if(i)i.click();}
  function importWaveBackup(file){
    if(!file)return;
    const reader=new FileReader();
    reader.onload=()=>{try{
      const data=JSON.parse(reader.result);
      if(!data||data.app!=='WAVE Music Player')throw new Error('Ungültiges Backup');
      if(data.wrappedStats&&typeof data.wrappedStats==='object'){wrappedStats={...wrappedStats,...data.wrappedStats};saveWrappedStats();}
      if(Array.isArray(data.favorites)){favorites=data.favorites.filter(id=>typeof id==='string');localStorage.setItem('wave_favorites',JSON.stringify(favorites));}
      if(Array.isArray(data.playlists)){playlists=data.playlists.filter(p=>p&&typeof p.id==='string'&&/^pl-\d{1,20}$/.test(p.id)&&typeof p.name==='string'&&Array.isArray(p.trackIds)).map(p=>({...p,name:p.name.slice(0,120),trackIds:p.trackIds.filter(id=>typeof id==='string')}));localStorage.setItem('wave_playlists',JSON.stringify(playlists));}
      if(Array.isArray(data.playHistory)){playHistory=data.playHistory.slice(0,40);localStorage.setItem('wave_play_history',JSON.stringify(playHistory));}
      if(data.lyricsByTrack&&typeof data.lyricsByTrack==='object'){lyricsByTrack=data.lyricsByTrack;localStorage.setItem('wave_lyrics_by_track',JSON.stringify(lyricsByTrack));}
      renderAll();showToast('Backup erfolgreich importiert. Lokale Audiodateien bitte erneut auswählen.');
    }catch(err){showToast('Backup konnte nicht gelesen werden: '+err.message);}};
    reader.readAsText(file);
  }
  const backupInput=document.createElement('input');backupInput.type='file';backupInput.accept='.json,application/json';backupInput.hidden=true;backupInput.addEventListener('change',()=>{importWaveBackup(backupInput.files?.[0]);backupInput.value='';});document.body.appendChild(backupInput);backupInput.id='backupInput';
  function openSleepTimer() {
    const answer = prompt('Wiedergabe in wie vielen Minuten stoppen? (1–180)\nLeer lassen oder 0 = Timer abbrechen.');
    if (answer === null) return;
    const minutes = Number(answer);
    if (!Number.isFinite(minutes) || minutes < 0 || minutes > 180) { showToast('Bitte eine Zeit zwischen 1 und 180 Minuten eingeben.'); return; }
    if (waveSleepTimer) { clearTimeout(waveSleepTimer); waveSleepTimer = null; }
    if (minutes === 0) { showToast('Sleep-Timer abgebrochen.'); return; }
    waveSleepTimer = setTimeout(() => { audio.pause(); isPlaying = false; updatePlayerUI(); renderView(); waveSleepTimer = null; showToast('Sleep-Timer: Wiedergabe beendet. Gute Nacht!'); }, minutes * 60000);
    showToast(`Sleep-Timer aktiviert: ${minutes} Minuten.`);
  }
  function exportWaveBackup() {
    const payload = {app:'WAVE Music Player',version:3,exportedAt:new Date().toISOString(),wrappedStats,favorites,playlists,playHistory,lyricsByTrack,trackCatalog:tracks.map(t=>({id:t.id,title:t.title,artist:t.artist,album:t.album,duration:t.duration,fileName:t.fileName,gradient:t.gradient}))};
    const blob = new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href=url; a.download='WAVE-Backup-'+new Date().toISOString().slice(0,10)+'.json'; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
    showToast('WAVE-Backup exportiert. Audiodateien selbst sind nicht enthalten.');
  }
  document.addEventListener('keydown', e => {
    const tag = (e.target && e.target.tagName || '').toUpperCase();
    if (['INPUT','TEXTAREA','SELECT'].includes(tag) || e.target?.isContentEditable || document.getElementById('lyricsOverlay')?.classList.contains('open')) return;
    if (e.key === 'F11') { e.preventDefault(); toggleAppFullscreen(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') { e.preventDefault(); openMp3Picker(); }
    else if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    else if (e.key === 'ArrowRight' && currentView !== 'wrapped') nextTrack(true);
    else if (e.key === 'ArrowLeft' && currentView !== 'wrapped') prevTrack();
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); const input=document.getElementById('searchInput'); input?.focus(); }
  });


  async function toggleAppFullscreen() {
    const target = document.documentElement;
    try {
      if (!document.fullscreenElement) await target.requestFullscreen();
      else await document.exitFullscreen();
    } catch (_) { showToast('Vollbild konnte nicht aktiviert werden.'); }
  }
  async function toggleWrappedFullscreen() {
    const target = document.querySelector('.wrapped-shell');
    if (!target) return;
    try {
      if (document.fullscreenElement === target) await document.exitFullscreen();
      else await target.requestFullscreen();
    } catch (_) { showToast('Wrapped-Vollbild konnte nicht aktiviert werden.'); }
  }
  document.addEventListener('fullscreenchange', () => {
    const button = document.getElementById('fullscreenBtn');
    if (button) button.textContent = document.fullscreenElement ? '⛶ Vollbild beenden' : '⛶ Vollbild';
    if (!document.fullscreenElement && currentView === 'wrapped') rerenderWrapped();
  });

  function renderAll() {
    renderSidebarPlaylists();
    renderView();
    updatePlayerUI();
  }

  // Delegated click handling avoids fragile inline event references in dynamically rendered home cards.
  document.addEventListener('click', event => {
    const freeTarget = event.target.closest('[data-free-music]');
    if (freeTarget) { event.preventDefault(); event.stopPropagation(); playFreeMusic(freeTarget.getAttribute('data-free-music')); return; }
    const playTarget = event.target.closest('[data-wave-play]');
    if (!playTarget) return;
    event.preventDefault();
    event.stopPropagation();
    playTrackById(playTarget.getAttribute('data-wave-play'));
  });

  renderAll();
  (async () => {
    await restoreLocalAudio();
    if (wavePrefs.autoMetadata && navigator.onLine) {
      for (const track of tracks) {
        if (track.artist === 'Unbekannter Künstler') await enrichTrackMetadata(track);
      }
    }
    tracks.forEach(track => {
      if (track.artwork) return;
      fetchTrackArtwork(track);
    });
  })();
