/* =========================================================================
   Mes obligations face au risque inondation - Quint-Fonsegrives
   Application carte (Leaflet). Aucune dépendance de build : fichier chargé
   tel quel par index.html.

   Vue d'ensemble du fichier :
   1. Configuration & constantes
   2. Initialisation de la carte et des couches
   3. Chargement des données (GeoJSON)
   4. Sélection d'un bâtiment / rendu du panneau d'information
   4bis. Correction déclarative du bâtiment (par le visiteur)
   5. Recherche d'adresse (API Adresse - BAN) et géolocalisation
   6. Légende et bascule des couches
   7. Tableau de bord communal (élus, techniciens)
   ========================================================================= */

(() => {
  "use strict";

  /* ----------------------------------------------------------------------
   * 1. Configuration
   * -------------------------------------------------------------------- */

  const CONFIG = {
    // Centre approximatif de la commune et niveau de zoom initial
    center: [43.5813, 1.5429],
    zoom: 15,
    minZoom: 12,
    maxZoom: 19,
    // Code INSEE de la commune, utilisé pour restreindre la recherche d'adresse
    codeInsee: "31445",
    dataUrls: {
      zonage: "data/zonage_pprin.geojson",
      batimentsZone: "data/batiments_ppri.geojson",
      batimentsHorsZone: "data/batiments_hors_zone.geojson",
      erp: "data/erp.geojson",
      hauteurEau: "data/hauteur_eau.geojson",
    },
    // Doit rester cohérent avec les couleurs utilisées lors de l'export
    // (voir docs/METHODOLOGIE.md et scripts/export_geojson.py)
    zoneOrder: ["Bi", "Ji", "Ri", "GHi", "Pi"],
    zoneShortNames: {
      Bi: "Bleue",
      Ji: "Jaune",
      Ri: "Rouge",
      GHi: "Grise hachurée",
      Pi: "Pourpre",
    },
  };

  // Obligations de la commune (chapitre 4 du règlement du PPRi), indépendantes
  // de tout bâtiment précis. Texte repris tel quel du règlement
  // (RGT_QUINT-FONSEGRIVES.pdf, chapitre 4) : voir docs/METHODOLOGIE.md et
  // l'espace « Élus & collectivités » (tableau de bord communal).
  const OBLIGATIONS_COLLECTIVITE = [
    {
      code: "4.1",
      title: "Plan Communal de Sauvegarde (PCS)",
      delai: "2 ans",
      text:
        "En l'absence de PCS à l'approbation du PPR, la commune élabore un PCS précisant les modalités d'information et " +
        "d'alerte de la population, le protocole de secours et d'évacuation des établissements sensibles, les mesures " +
        "de mise en sécurité des parkings souterrains et un plan de circulation et d'évacuation.",
      public: "commune",
    },
    {
      code: "4.2",
      title: "Établissements sensibles existants",
      delai: "1 an / 5 ans",
      text:
        "Étude de vulnérabilité spécifique (sauvegarde des personnes + vulnérabilité du bâti) sous 1 an. En zone " +
        "d'aléa fort, mise en œuvre des mesures dans la limite de 10 % de la valeur vénale du bien, sous 5 ans.",
      public: "gestionnaires d'établissements",
    },
    {
      code: "4.3",
      title: "Biens et activités existants",
      delai: "6 mois à 5 ans",
      text:
        "Mise hors d'eau des stockages de produits dangereux (5 ans), balisage des piscines au-dessus de la cote de " +
        "référence (2 ans), signalisation de l'inondabilité des parkings (6 mois).",
      public: "propriétaires, exploitants",
    },
    {
      code: "4.4",
      title: "Gestionnaires de réseaux publics",
      delai: "2 ans",
      text:
        "Verrouillage des tampons en parties basses des réseaux, mise hors d'eau des postes électriques moyenne et " +
        "basse tension, protection des équipements sensibles de télécommunication.",
      public: "gestionnaires de réseaux",
    },
    {
      code: "4.5",
      title: "Recommandations (non obligatoires)",
      delai: "recommandé",
      text:
        "Mesures recommandées aux biens et activités existants : étanchéité des parties sous PHEC, ouverture « fusible » " +
        "en rez-de-chaussée si PHEC > 1 m, dispositif de coupure des réseaux (électricité, gaz, eau) au-dessus des PHEC, " +
        "compteurs et chaudières hors d'eau, ouverture suffisante pour évacuer les biens déplaçables, lestage des citernes " +
        "enterrées en période de crue, entretien des fossés et réseaux pluviaux, conseil technique avant plantation de " +
        "haies ou d'arbres.",
      public: "propriétaires, exploitants, habitants",
    },
    {
      code: "4.6",
      title: "Entretien des cours d'eau",
      delai: "continu",
      text:
        "Les riverains, propriétaires des berges et du lit, assurent le libre écoulement : entretien des ouvrages de " +
        "protection, curage des fossés, débroussaillage sélectif et élagage en berge.",
      public: "riverains",
    },
    {
      code: "4.7",
      title: "Information préventive du maire",
      delai: "tous les 2 ans",
      text:
        "Information de la population (existence et caractéristiques du risque, modalités d'alerte, numéros d'appel, " +
        "conduite à tenir), avec affichage obligatoire dans les locaux publics.",
      public: "commune",
    },
  ];

  // Socle commun : prescriptions applicables à toutes les zones inondables du
  // PPRi (chapitre 2 du règlement), indépendamment du bâtiment. Voir
  // l'espace « Services techniques » (socle commun par zone).
  const SOCLE_COMMUN = [
    {
      title: "Aménagements, infrastructures",
      text:
        "Ouvrages de protection : étude d'impact globale, ne pas aggraver les risques ailleurs. Franchissements de " +
        "cours d'eau dimensionnés pour la plus grosse crue connue. Équipements sensibles au-dessus des PHEC.",
    },
    {
      title: "Utilisations des sols",
      text:
        "Parkings : inondabilité signalée, accès interdit en crue. Stockage de matières dangereuses hors d'eau. " +
        "Clôtures à transparence hydraulique. Réseaux eaux pluviales/assainissement étanches, clapets anti-retour.",
    },
    {
      title: "Stations de traitement des eaux usées",
      text:
        "Implantation en zone inondable proscrite par principe. Dérogation possible sous conditions (hors d'eau pour " +
        "une crue quinquennale, installations électriques pour une crue centennale), demande préalable auprès du Préfet.",
    },
    {
      title: "Aires d'accueil des gens du voyage",
      text:
        "Interdites en zone inondable par principe. Dérogation possible en aléa faible (< 50 cm), zone urbanisée, avec " +
        "plan de secours communal adapté. Pas d'extension de capacité des aires existantes.",
    },
  ];

  // Métadonnées d'affichage par zone (socle commun, Services techniques) :
  // DOIVENT rester cohérentes avec --zone-* dans src/css/style.css.
  const ZONE_META = {
    Bi: { label: "Bleue", color: "#4fa8e0", desc: "zone urbanisée, aléa moyen à faible" },
    Ji: { label: "Jaune", color: "#fbc02d", desc: "zone non urbanisée, aléa moyen à faible" },
    Ri: { label: "Rouge", color: "#e2001a", desc: "aléa fort" },
    GHi: { label: "Grise hachurée", color: "#8a8a8a", desc: "crue historique" },
  };

  // Exceptions au socle commun propres à certaines zones (règlement PPRi).
  const ZONE_EXCEPTIONS = {
    Ri: "création de station d'épuration proscrite (STEP non dérogeable en aléa fort).",
    GHi:
      "étude géotechnique G2 AVP obligatoire avant toute construction nécessitant des fondations " +
      "(régime neuf comme existant).",
  };

  /* ----------------------------------------------------------------------
   * 2. Carte
   * -------------------------------------------------------------------- */

  const map = L.map("map", {
    center: CONFIG.center,
    zoom: CONFIG.zoom,
    minZoom: CONFIG.minZoom,
    maxZoom: CONFIG.maxZoom,
    zoomControl: false,
  });

  L.control.zoom({ position: "bottomright" }).addTo(map);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">contributeurs OpenStreetMap</a>',
    maxZoom: 19,
  }).addTo(map);

  const layers = {
    zonage: L.layerGroup(),
    horsZone: L.layerGroup(),
    batiments: L.layerGroup(),
    erp: L.layerGroup(),
    hauteurEau: L.layerGroup(),
  };
  layers.zonage.addTo(map);
  layers.batiments.addTo(map);
  layers.erp.addTo(map);
  // Les bâtiments hors zone sont masqués par défaut : ce sont 5400+ polygones
  // qui n'apportent pas d'information tant qu'on n'a pas cliqué dessus ; les
  // afficher par défaut alourdirait la carte pour un intérêt limité.
  // L'utilisateur peut les activer depuis la légende.
  // La hauteur d'eau estimée est également masquée par défaut : elle double
  // visuellement le fond de zonage (déjà coloré par aléa) ; l'utilisateur
  // l'active depuis la légende s'il veut voir la lame d'eau continue plutôt
  // que la valeur ponctuelle par bâtiment (affichée dans le panneau).

  let selectedLayer = null;
  const defaultStyleCache = new WeakMap();

  /* ----------------------------------------------------------------------
   * 2bis. Parcours (Habitants / Élus & collectivités / Services techniques)
   * ----------------------------------------------------------------------
   * LEXALÉA propose 3 parcours distincts depuis un écran d'accueil. Le
   * parcours choisi (appMode) détermine : le contenu par défaut du panneau
   * (showWelcomePanel), le comportement du clic sur le zonage (socle commun
   * en Services techniques, cf. onEachZonage), le dépliage par défaut des
   * détails techniques du panneau bâtiment (renderBuildingPanel), et la
   * visibilité du tableau de bord communal (réservé aux Élus & collectivités,
   * cf. style.css). La carte Leaflet est partagée par les 3 parcours (un seul
   * conteneur, un seul jeu de données) : seuls l'habillage et les
   * interactions changent.
   * -------------------------------------------------------------------- */

  const MODE_BADGE_LABEL = {
    habitants: "Espace Habitants",
    elus: "Espace Élus & collectivités",
    services: "Espace Services techniques",
  };

  const appBody = document.getElementById("app-body");
  const accueilScreen = document.getElementById("screen-accueil");
  const appHeader = document.getElementById("app-header");
  const screenMap = document.getElementById("screen-map");
  const modeBadge = document.getElementById("mode-badge");
  const navRetourAccueil = document.getElementById("nav-retour-accueil");
  const mobileNavRetourAccueil = document.getElementById("mobile-nav-retour");
  const navBrand = document.getElementById("nav-brand");

  let appMode = null;

  function setMode(mode) {
    appMode = mode;
    appBody.dataset.mode = mode;
    accueilScreen.hidden = true;
    appHeader.hidden = false;
    screenMap.hidden = false;
    modeBadge.textContent = MODE_BADGE_LABEL[mode] || "";
    clearSelection();
    clearDashboardFilter();
    showWelcomePanel(true);
    // Carte d'accueil toujours dépliée (même sur mobile, où le panneau est
    // normalement replié en aperçu) : avec le voile qui assombrit la carte
    // derrière elle, elle doit être entièrement visible dès l'arrivée dans
    // le parcours plutôt que masquée sous la poignée du bottom sheet.
    setPanelExpanded(true);
    if (mobileNav.classList.contains("open")) {
      mobileNav.classList.remove("open");
      menuToggle.setAttribute("aria-expanded", "false");
    }
    // Reporté à l'évènement suivant (setTimeout 0) pour deux raisons :
    // - la carte a été initialisée alors que son conteneur était masqué
    //   (display:none, écran d'accueil) : Leaflet continue de croire que le
    //   conteneur fait 0×0 tant qu'on ne lui redemande pas explicitement de
    //   recalculer sa taille une fois affiché ;
    // - ouvrir le tableau de bord communal pendant la phase de propagation
    //   du clic qui a déclenché setMode() le ferait immédiatement refermer
    //   par l'écouteur « clic en dehors » du tableau de bord (cf. §7), qui
    //   reçoit ce même évènement juste après.
    setTimeout(() => {
      map.invalidateSize();
      setDashboardOpen(mode === "elus");
    }, 0);
  }

  function showAccueil() {
    appMode = null;
    delete appBody.dataset.mode;
    accueilScreen.hidden = false;
    appHeader.hidden = true;
    screenMap.hidden = true;
    clearSelection();
    clearDashboardFilter();
    setDashboardOpen(false);
  }

  document.querySelectorAll(".accueil-btn").forEach((btn) => {
    btn.addEventListener("click", () => setMode(btn.dataset.mode));
  });

  [navRetourAccueil, mobileNavRetourAccueil, navBrand].forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      showAccueil();
    });
  });

  /* ----------------------------------------------------------------------
   * 3. Chargement des données
   * -------------------------------------------------------------------- */

  async function loadJSON(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Échec du chargement de ${url} (${res.status})`);
    return res.json();
  }

  function styleZonage(feature) {
    return {
      color: feature.properties.zoneColor,
      weight: 1,
      fillColor: feature.properties.zoneColor,
      fillOpacity: 0.28,
    };
  }

  // Tous les bâtiments (en zone réglementée ou non) sont affichés dans une
  // même couleur neutre (gris foncé) : la couleur de zone reste portée par
  // le fond réglementaire (styleZonage) et la légende, ce qui évite une
  // carte où chaque bâtiment redouble déjà la couleur du fond sous lui.
  const BUILDING_FILL = "#4a4f57";
  const BUILDING_STROKE = "#2c3036";

  function styleBatiment() {
    return {
      color: BUILDING_STROKE,
      weight: 1,
      fillColor: BUILDING_FILL,
      fillOpacity: 0.75,
    };
  }

  function styleHorsZone() {
    return {
      color: BUILDING_STROKE,
      weight: 0.5,
      fillColor: BUILDING_FILL,
      fillOpacity: 0.35,
    };
  }

  // Couche de hauteur d'eau estimée (TIN des cotes de crue - MNT sol LiDAR
  // HD), par classe de hauteur plutôt qu'en continu : voir
  // docs/METHODOLOGIE.md pour le détail du calcul. feature.properties.classeColor
  // porte déjà la couleur, comme feature.properties.zoneColor pour le zonage.
  function styleHauteurEau(feature) {
    return {
      color: feature.properties.classeColor,
      weight: 0,
      fillColor: feature.properties.classeColor,
      fillOpacity: 0.55,
    };
  }

  function highlightStyle() {
    return { color: "#111418", weight: 3, fillOpacity: 0.9 };
  }

  function onEachBatiment(feature, layer) {
    // Copie (et non simple référence) : Leaflet mute layer.options en place
    // à chaque setStyle(), donc garder une référence ferait pointer le
    // « style d'origine » vers le dernier style appliqué au lieu du vrai
    // style de départ, empêchant toute restauration correcte (sélection
    // d'un bâtiment comme filtres du tableau de bord, §7).
    defaultStyleCache.set(layer, { ...layer.options });
    layer.on("click", () => selectBuilding(layer, feature));
    layer.on("keypress", (e) => {
      if (e.originalEvent && (e.originalEvent.key === "Enter" || e.originalEvent.key === " ")) {
        selectBuilding(layer, feature);
      }
    });
  }

  // À faible zoom, les bâtiments (petits polygones) sont difficiles à
  // atteindre précisément au clic : un clic dans une zone qui ne touche
  // aucun bâtiment retombe sur le polygone de zonage. On affiche alors une
  // réponse minimale (zone + invitation à zoomer) plutôt que de ne rien
  // faire, ce qui serait déroutant pour l'utilisateur.
  function onEachZonage(feature, layer) {
    layer.on("click", (e) => {
      clearSelection();
      if (appMode === "services") {
        renderZonePanel(feature.properties.zoneCode, feature.properties.zoneLabel);
        if (window.innerWidth < 860) {
          map.flyTo(e.latlng, Math.max(map.getZoom() + 1, 16), { duration: 0.5 });
        }
        return;
      }
      renderZoneFallbackPanel(feature.properties);
      setPanelExpanded(true);
      if (window.innerWidth < 860) {
        map.flyTo(e.latlng, Math.max(map.getZoom() + 2, 17), { duration: 0.5 });
      } else {
        map.setView(e.latlng, Math.max(map.getZoom() + 2, 17));
      }
    });
  }

  // Socle commun applicable à une zone (parcours Services techniques) :
  // accessible par clic sur le zonage (ci-dessus), ou depuis les raccourcis
  // de zone du panneau d'accueil de ce parcours (showWelcomePanel).
  function renderZonePanel(code, zoneLabel) {
    dismissWelcomeIntro();
    panelCloseBtn.hidden = false;
    const meta = ZONE_META[code] || { label: code, color: "#9e9e9e", desc: "" };
    panelZoneDot.style.background = meta.color;
    panelTitle.textContent = `Zone ${meta.label} (${code}) : socle commun`;
    panelSubtitle.textContent = zoneLabel || meta.desc;

    const exception = ZONE_EXCEPTIONS[code];
    let html = `
      <div class="intro-block">
        ${badge(`Zone ${meta.label}`, meta.color)}
        <p>Socle commun applicable à toutes les zones inondables du PPRi « Marcaissonne-Sauneseillonne »,
        ainsi que les éventuelles exceptions propres à cette zone.</p>
      </div>
    `;
    if (exception) {
      html += `
        <div class="zone-exception-callout">
          <strong>Exception pour cette zone :</strong> ${escapeHtml(exception)}
        </div>
      `;
    }
    html += SOCLE_COMMUN.map(
      (t) => `
      <div class="socle-theme-card">
        <h4>${escapeHtml(t.title)}</h4>
        <p>${escapeHtml(t.text)}</p>
      </div>
    `
    ).join("");

    panelBody.innerHTML = html;
    setPanelExpanded(true);
  }

  function renderZoneFallbackPanel(p) {
    dismissWelcomeIntro();
    panelCloseBtn.hidden = false;
    panelZoneDot.style.background = p.zoneColor;
    panelTitle.textContent = CONFIG.zoneShortNames[p.zoneCode]
      ? `Zone ${CONFIG.zoneShortNames[p.zoneCode]}`
      : "Zone réglementée";
    panelSubtitle.textContent = p.zoneLabel || "";
    panelBody.innerHTML = `
      <div class="intro-block">
        ${badge(CONFIG.zoneShortNames[p.zoneCode] || p.zoneCode, p.zoneColor)}
        <p>Ce point se trouve dans une zone réglementée par le PPRi. La carte
        vient de zoomer : cliquez maintenant directement sur le contour de
        votre bâtiment pour afficher ses obligations précises.</p>
      </div>
    `;
  }

  function onEachErp(feature, latlng) {
    const color = feature.properties.zoneColor || "#9E9E9E";
    const marker = L.circleMarker(latlng, {
      radius: 7,
      color: "#ffffff",
      weight: 2,
      fillColor: color,
      fillOpacity: 0.95,
      className: "erp-marker",
    });
    marker.bindPopup(renderErpPopup(feature.properties), { maxWidth: 280 });
    // Nécessaire pour que le tableau de bord (§7) puisse restaurer le style
    // d'origine d'un marqueur ERP après un filtre (voir onEachBatiment, qui
    // fait de même pour les bâtiments dès leur création ; copie superficielle
    // pour la même raison : setStyle() mute marker.options en place).
    defaultStyleCache.set(marker, { ...marker.options });
    return marker;
  }

  function renderErpPopup(p) {
    const zone = p.zoneCode
      ? `en zone <strong>${escapeHtml(CONFIG.zoneShortNames[p.zoneCode] || p.zoneCode)}</strong>`
      : "hors zonage réglementaire";
    return `
      <strong>${escapeHtml(p.nom || "Établissement")}</strong><br>
      ${p.activite ? escapeHtml(p.activite) + "<br>" : ""}
      ${p.adresse ? `<span class="text-muted">${escapeHtml(p.adresse)}</span><br>` : ""}
      <span>Situé ${zone} du PPRi inondation.</span>
      ${
        p.classeVulnerabilite
          ? `<br><span class="text-muted">Sensibilité : ${escapeHtml(p.classeVulnerabilite)}</span>`
          : ""
      }
      <br><a href="glossaire.html" target="_blank" rel="noopener">Comprendre les obligations ERP</a>
    `;
  }

  async function init() {
    try {
      const [zonage, batZone, batHors, erp, hauteurEau] = await Promise.all([
        loadJSON(CONFIG.dataUrls.zonage),
        loadJSON(CONFIG.dataUrls.batimentsZone),
        loadJSON(CONFIG.dataUrls.batimentsHorsZone),
        loadJSON(CONFIG.dataUrls.erp),
        loadJSON(CONFIG.dataUrls.hauteurEau),
      ]);

      L.geoJSON(zonage, { style: styleZonage, onEachFeature: onEachZonage }).addTo(layers.zonage);

      L.geoJSON(batHors, {
        style: styleHorsZone,
        onEachFeature: onEachBatiment,
      }).addTo(layers.horsZone);

      L.geoJSON(batZone, {
        style: styleBatiment,
        onEachFeature: onEachBatiment,
      }).addTo(layers.batiments);

      L.geoJSON(erp, { pointToLayer: onEachErp }).addTo(layers.erp);

      L.geoJSON(hauteurEau, { style: styleHauteurEau }).addTo(layers.hauteurEau);

      window.__appData = { zonage, batZone, batHors, erp, hauteurEau };
      document.dispatchEvent(new CustomEvent("app:data-ready"));
    } catch (err) {
      console.error(err);
      showFatalError(
        "Les données cartographiques n'ont pas pu être chargées. " +
          "Vérifiez votre connexion puis rechargez la page."
      );
    }
  }

  function showFatalError(message) {
    const body = document.getElementById("panel-body");
    body.innerHTML = `<div class="notice">${escapeHtml(message)}</div>`;
    setPanelExpanded(true);
  }

  /* ----------------------------------------------------------------------
   * 4. Sélection d'un bâtiment & panneau d'information
   * -------------------------------------------------------------------- */

  const panel = document.getElementById("info-panel");
  const panelBody = document.getElementById("panel-body");
  const panelTitle = document.getElementById("panel-title");
  const panelSubtitle = document.getElementById("panel-subtitle");
  const panelZoneDot = document.getElementById("panel-zone-dot");
  const panelHandleBtn = document.getElementById("panel-handle");
  const panelCloseBtn = document.getElementById("panel-close");
  const panelBackdrop = document.getElementById("panel-backdrop");

  function setPanelExpanded(expanded) {
    panel.classList.toggle("expanded", expanded);
    panelHandleBtn.setAttribute("aria-expanded", String(expanded));
  }

  panelHandleBtn.addEventListener("click", () => {
    setPanelExpanded(!panel.classList.contains("expanded"));
  });

  panelCloseBtn.addEventListener("click", () => {
    clearSelection();
    showWelcomePanel(false);
  });

  // --- Écran d'accueil du panneau : présenté en carte centrée au-dessus
  //     d'un voile assombrissant la carte (voir .panel-welcome-intro /
  //     .panel-backdrop, style.css), tant qu'aucun bâtiment ou zone n'a été
  //     sélectionné. dismissWelcomeIntro() referme ce voile pour rendre la
  //     carte pleinement interactive ; le panneau garde alors son même
  //     contenu d'accueil, simplement ancré en latéral (cf. .info-panel de
  //     base). Appelé au clic sur le voile, sur l'action « Explorer la
  //     carte », et par défense en tête de chaque fonction de rendu d'une
  //     sélection (renderBuildingPanel, renderZonePanel,
  //     renderZoneFallbackPanel).
  function dismissWelcomeIntro() {
    panel.classList.remove("panel-welcome-intro");
    panelBackdrop.classList.remove("visible");
    setTimeout(() => {
      panelBackdrop.hidden = true;
    }, 220);
  }

  panelBackdrop.addEventListener("click", dismissWelcomeIntro);

  function clearSelection() {
    if (selectedLayer) {
      const original = defaultStyleCache.get(selectedLayer);
      if (original) selectedLayer.setStyle(original);
      selectedLayer = null;
    }
  }

  function selectBuilding(layer, feature) {
    clearSelection();
    selectedLayer = layer;
    layer.setStyle(highlightStyle());
    if (layer.bringToFront) layer.bringToFront();

    // Centroïde du bâtiment (coordonnées affichées dans les détails
    // techniques) : calculé une fois ici, réutilisé par renderBuildingPanel
    // et par ses ré-appels depuis le bloc de correction (même référence
    // `feature.properties`).
    let bounds = null;
    if (layer.getBounds) {
      bounds = layer.getBounds();
      const c = bounds.getCenter();
      feature.properties.__centroid = { lat: c.lat, lng: c.lng };
    }

    renderBuildingPanel(feature.properties);
    setPanelExpanded(true);

    // Sur mobile, on centre la carte un peu au-dessus du panneau pour que
    // le bâtiment reste visible pendant que le panneau occupe le bas d'écran.
    if (bounds && window.innerWidth < 860) {
      map.flyTo(bounds.getCenter(), Math.max(map.getZoom(), 17), { duration: 0.5 });
    } else if (bounds) {
      map.panTo(bounds.getCenter());
    }
  }

  // Certains champs numériques de l'export GeoJSON portent la chaîne
  // littérale "NULL" plutôt qu'une valeur JSON null (voir
  // scripts/export_geojson.py) : ce garde-fou évite d'afficher "NULL" tel
  // quel dans le panneau (ex. nombre de logements, hauteur inconnus).
  function hasValue(v) {
    return v !== null && v !== undefined && v !== "" && v !== "NULL";
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function badge(text, color) {
    return `<span class="badge" style="background:${color}">${escapeHtml(text)}</span>`;
  }

  /* --- Contextualisation des mesures selon l'usage du bâtiment -------------
   * Les champs `diagnostic` / `zoneRefuge` du GeoJSON sont identiques pour
   * tous les bâtiments d'une zone (docs/METHODOLOGIE.md §2) : ils ne tiennent
   * pas compte de l'usage. Or le chapitre 4 du règlement ne vise pas tout le
   * monde :
   *  - §4.2 : l'étude de vulnérabilité ne s'impose qu'aux gestionnaires
   *    d'ÉTABLISSEMENTS SENSIBLES existants (enseignement, soin, santé,
   *    secours) : jamais aux habitations ni aux annexes ;
   *  - §4.3 : obligations pour les biens et activités existants, toutes
   *    zones inondables, chacune conditionnée à ce que l'on possède
   *    (cuve, piscine, parking...) ;
   *  - §4.5 : recommandations (non obligatoires).
   * La zone refuge n'est pas une mesure sur l'existant : c'est une condition
   * des projets d'extension (règlement, chapitre 3), affichée avec les
   * règles de travaux.
   * L'usage est déduit de `typologie` (BD TOPO / BDNB, ou correction du
   * visiteur). Usage inconnu ou « activité » : on ne peut pas savoir si
   * l'établissement est sensible, la mesure est donc présentée sous
   * condition plutôt que masquée ou affirmée.
   * ------------------------------------------------------------------- */
  function classifyUsage(typologie) {
    const t = (typologie || "").toLowerCase();
    if (t.startsWith("maison individuelle")) return "individuelle";
    if (t.startsWith("logement collectif")) return "collectif";
    if (t.startsWith("annexe")) return "annexe";
    if (t.startsWith("activit") || t.startsWith("entreprise")) return "activite";
    return "indetermine";
  }

  const USAGES_TOUS = ["individuelle", "collectif", "annexe", "activite", "indetermine"];

  // §4.3 du règlement : obligatoires pour les biens et activités existants.
  const MESURES_4_3 = [
    {
      title: "Cuve à gaz ou à mazout, produits polluants ou flottants",
      text: "Si vous en possédez : mettre en place un dispositif empêchant leur dispersion par les eaux.",
      usages: USAGES_TOUS,
    },
    {
      title: "Stockage de produits dangereux",
      text:
        "Si vous en stockez : mise hors d'eau (liste fixée par la nomenclature des installations classées et le " +
        "règlement sanitaire départemental).",
      usages: ["annexe", "activite", "indetermine"],
    },
    {
      title: "Groupe électrogène ou dispositif de fonctionnement autonome",
      text: "Si vous en avez : mise hors d'eau ou étanchéité du dispositif.",
      usages: USAGES_TOUS,
    },
    {
      title: "Piscine existante de particulier",
      text: "Si vous en avez une : balisage visible au-dessus de la cote de référence.",
      usages: ["individuelle", "collectif", "indetermine"],
    },
    {
      title: "Aire de stationnement privée ou publique",
      text:
        "Si vous en gérez une : indiquer l'inondabilité de façon visible pour tout utilisateur et prévoir " +
        "l'interdiction d'accès et l'évacuation rapide des véhicules en cas de prévision de crue.",
      usages: ["collectif", "activite", "indetermine"],
    },
  ];

  // §4.5 du règlement : recommandations (non obligatoires) pour l'existant.
  // La mesure d'étanchéité / d'ouverture « fusible » dépend de la hauteur
  // d'eau (seuil de 1 m) : choisie d'après l'estimation du bâtiment si elle
  // existe, sinon présentée avec sa condition.
  function mesuresRecommandees(hauteurEauM) {
    const items = [];
    if (hauteurEauM === null || hauteurEauM === undefined || Number.isNaN(hauteurEauM)) {
      items.push(
        "Étanchéité des parties du bâtiment situées sous les plus hautes eaux (obturation des ouvertures, " +
          "relèvement des seuils) si les hauteurs d'eau sont inférieures à 1 m ; ouverture « fusible » en " +
          "rez-de-chaussée si elles sont supérieures à 1 m."
      );
    } else if (hauteurEauM < 1) {
      items.push(
        "Étanchéité des parties du bâtiment situées sous les plus hautes eaux (obturation des ouvertures, " +
          "relèvement des seuils) : la hauteur d'eau estimée pour votre bâtiment est inférieure à 1 m."
      );
    } else {
      items.push(
        "Ouverture « fusible » en rez-de-chaussée : la hauteur d'eau estimée pour votre bâtiment est supérieure à 1 m."
      );
    }
    items.push(
      "Dispositif de coupure des réseaux techniques (électricité, gaz, eau) placé au-dessus des plus hautes eaux.",
      "Compteurs électriques et chaudières au-dessus des plus hautes eaux, ou protégés par un dispositif d'étanchéité.",
      "Ouverture de dimensions suffisantes pour évacuer les biens déplaçables situés sous les plus hautes eaux.",
      "Citernes enterrées : remplissage maximum en période propice aux crues, pour les lester.",
      "Entretien suffisant des fossés et réseaux d'évacuation des eaux pluviales.",
      "Avant de planter haies ou arbres : conseil technique sur les essences et implantations."
    );
    return items;
  }

  /* ----------------------------------------------------------------------
   * Règles de travaux par zone × usage (règlement, chapitre 3)
   * ----------------------------------------------------------------------
   * Le champ `regime` du GeoJSON est un texte unique par zone qui énumère
   * tous les usages. Le règlement, lui, est un tableau « type de travaux ×
   * prescriptions » propre à chaque zone. On le reprend ici, résumé en
   * langage clair, pour n'afficher que les lignes qui concernent l'usage du
   * bâtiment (voir classifyUsage). Chaque ligne cite son numéro d'article
   * (« réf. ») pour que le lecteur puisse vérifier dans le règlement.
   *
   * Zones : Ri = rouge, Ji = jaune, Bi = bleue, GHi = grise hachurée.
   * Le règlement jaune renvoie « idem zone rouge » pour la plupart des
   * lignes : elles sont reprises explicitement pour que chaque zone se lise
   * seule.
   *
   * Usage inconnu (« indetermine ») : on montre les lignes d'habitation ET
   * d'activité plutôt que d'en masquer une, avec un rappel pour corriger.
   * Résumés fidèles mais non exhaustifs : le règlement fait foi.
   * ------------------------------------------------------------------- */
  const U_HAB = ["individuelle", "collectif", "indetermine"];
  const U_ANNEXE = ["individuelle", "collectif", "annexe", "indetermine"];
  const U_ACT = ["activite", "indetermine"];
  const T_PHEC_FLOOR =
    "premier plancher au-dessus des PHEC (plus hautes eaux connues)";
  const T_EQUIP =
    "équipements sensibles (électricité, chaudière…) au-dessus des PHEC ou rendus étanches avec mise hors service automatique ; " +
    "matériaux peu vulnérables à l'eau sous les PHEC";

  const TRAVAUX_REGLES = {
    Ri: {
      nouvelles: {
        lead:
          "Interdites en zone rouge, sauf les petites exceptions ci-dessous. Restent aussi interdits : sous-sols, remblais, parkings silos, " +
          "nouveaux établissements accueillant du public vulnérable et constructions de secours.",
        items: [
          { ref: "3.1.2", usages: U_ANNEXE, title: "Abri de jardin, garage ou local de piscine (annexe légère)",
            text: "20 m² d'emprise au plus, sans habitation, une seule fois par unité foncière depuis l'approbation du PPRi ; " + T_EQUIP + "." },
          { ref: "3.1.3", usages: U_ANNEXE, title: "Abri ouvert de stationnement (carport)",
            text: "Ne pas gêner l'écoulement ni le stockage des eaux ; changement de destination interdit." },
          { ref: "3.1.5", usages: U_ANNEXE, title: "Cabanon de jardinage familial",
            text: "10 m² par parcelle (50 m² si un bâtiment commun dessert plusieurs parcelles), réservé au matériel de jardin." },
          { ref: "3.1.7", usages: U_HAB, title: "Piscine de plein air",
            text: "Margelles au niveau du terrain naturel, ouvrage signalé par un marquage visible au-dessus des PHEC ; équipements techniques protégés." },
          { ref: "3.1.1", usages: U_ACT, title: "Accès de sécurité extérieurs",
            text: "Plates-formes, voiries, escaliers hors d'eau pour évacuer le public (valides, handicapées ou brancardées), pour les bâtiments recevant du public." },
          { ref: "3.1.6", usages: U_ACT, title: "Serre tunnel démontable",
            text: "Parois relevables pour laisser passer l'eau, implantation dans le sens d'écoulement." },
          { ref: "3.1.4", usages: USAGES_TOUS, title: "Local technique ou sanitaire lié à l'existant",
            text: "20 m² d'emprise au plus (sauf impossibilité réglementaire, avec étude hydraulique), sans occupation permanente, plancher hors PHEC ; " + T_EQUIP + "." },
        ],
      },
      existantes: {
        lead: "Autorisées sous conditions, avec des extensions très limitées.",
        items: [
          { ref: "3.2.5", usages: U_HAB, title: "Extension de l'habitation",
            text: "20 m² d'emprise au plus, une seule fois depuis l'approbation, sans nouveau logement, dans l'ombre hydraulique du bâtiment existant ; " +
              T_PHEC_FLOOR + " (si impossible pour raison fonctionnelle justifiée : niveau refuge adapté) ; " + T_EQUIP + "." },
          { ref: "3.2.6", usages: U_ANNEXE, title: "Extension d'une annexe (abri, garage…)",
            text: "20 m² d'emprise au plus, une seule fois, sans habitation, dans l'ombre hydraulique du bâtiment existant ; " + T_EQUIP + "." },
          { ref: "3.2.8", usages: U_ACT, title: "Établissement sensible (enseignement, soin, santé)",
            text: "Extension de 20 % de l'emprise au plus (dans la limite du tiers de la parcelle), une seule fois, sans augmenter la capacité d'accueil ou d'hébergement ; " +
              T_PHEC_FLOOR + " ; plan de secours obligatoire." },
          { ref: "3.2.9", usages: U_ACT, title: "ERP, commerce, artisanat, industrie",
            text: "Extension de 20 % de l'emprise au plus (dans la limite du tiers de la parcelle), une seule fois, sans créer d'hébergement ; " + T_PHEC_FLOOR + "." },
          { ref: "3.2.10", usages: U_ACT, title: "Bâtiment de sport ou de loisirs",
            text: "Extension de 20 % de l'emprise au plus, sans créer d'hébergement ; " + T_PHEC_FLOOR + " (sauf impossibilité fonctionnelle avec niveau refuge)." },
          { ref: "3.2.12", usages: U_ACT, title: "Bâtiment agricole",
            text: "Extension de 20 % de l'emprise au plus, une seule fois, sans créer d'hébergement ; stockages de produits polluants ou flottants : voir règles générales." },
          { ref: "3.2.1", usages: USAGES_TOUS, title: "Entretien courant",
            text: "Façades, toitures, réparations : autorisés, sans aggraver les risques." },
          { ref: "3.2.3", usages: USAGES_TOUS, title: "Reconstruction après sinistre (hors inondation)",
            text: "À emprise égale ou inférieure, au-dessus des PHEC, sans nouveau logement. La reconstruction après une inondation n'est pas listée parmi les cas autorisés." },
          { ref: "3.2.4", usages: USAGES_TOUS, title: "Démolition-reconstruction (mise aux normes, modernisation)",
            text: "Au-dessus des PHEC, à emprise égale ou inférieure, sans nouveau logement, au même endroit ou en zone de moindre risque ; étude d'ensemble au-delà de 200 m² d'emprise. Hors établissements sensibles." },
          { ref: "3.2.13", usages: USAGES_TOUS, title: "Local sanitaire ou technique de mise aux normes",
            text: "Extension de 20 % de l'emprise au plus ; plancher hors PHEC (sauf impossibilité fonctionnelle avec niveau refuge)." },
          { ref: "3.2.15", usages: USAGES_TOUS, title: "Surélévation pour réduire la vulnérabilité",
            text: "Plancher du niveau ajouté au-dessus des PHEC, sans nouveau logement." },
          { ref: "3.2.16", usages: USAGES_TOUS, title: "Changement de destination, aménagements internes",
            text: "Sans nouveau logement ni augmentation de l'emprise ; plancher hors PHEC (sauf impossibilité avec niveau refuge) ; pas de transformation en établissement sensible, hébergement ou habitation." },
        ],
      },
      phec: "À défaut d'isocote sur la carte de zonage, les PHEC sont prises à +2,50 m au-dessus du terrain naturel.",
    },

    Ji: {
      nouvelles: {
        lead:
          "Interdites comme en zone rouge, sauf les exceptions ci-dessous (dont des bâtiments agricoles nouveaux). Restent interdits : sous-sols, remblais, " +
          "nouveaux établissements accueillant du public vulnérable et constructions de secours.",
        items: [
          { ref: "3.1.2", usages: U_ANNEXE, title: "Abri de jardin, garage ou local de piscine (annexe légère)",
            text: "20 m² d'emprise au plus, sans habitation, une seule fois par unité foncière depuis l'approbation du PPRi ; " + T_EQUIP + "." },
          { ref: "3.1.3", usages: U_ANNEXE, title: "Abri ouvert de stationnement (carport)",
            text: "Ne pas gêner l'écoulement ni le stockage des eaux ; changement de destination interdit." },
          { ref: "3.1.5", usages: U_ANNEXE, title: "Cabanon de jardinage familial",
            text: "10 m² par parcelle (50 m² si un bâtiment commun dessert plusieurs parcelles), réservé au matériel de jardin." },
          { ref: "3.1.7", usages: U_HAB, title: "Piscine de plein air",
            text: "Margelles au niveau du terrain naturel, ouvrage signalé par un marquage visible au-dessus des PHEC ; équipements techniques protégés." },
          { ref: "3.1.1", usages: U_ACT, title: "Accès de sécurité extérieurs",
            text: "Plates-formes, voiries, escaliers hors d'eau pour évacuer le public, pour les bâtiments recevant du public." },
          { ref: "3.1.6", usages: U_ACT, title: "Serre tunnel démontable",
            text: "Parois relevables pour laisser passer l'eau, implantation dans le sens d'écoulement." },
          { ref: "3.1.8", usages: U_ACT, title: "Habitation de l'exploitant agricole",
            text: "Seulement si la présence permanente de l'exploitant est nécessaire ; " + T_PHEC_FLOOR + ", implantation dans le sens d'écoulement." },
          { ref: "3.1.9", usages: U_ACT, title: "Bâtiment agricole (activité, stockage, élevage)",
            text: "Dans le sens d'écoulement des eaux ou avec transparence hydraulique sous les PHEC ; " + T_EQUIP + "." },
          { ref: "3.1.10", usages: USAGES_TOUS, title: "Cuve ou silo",
            text: "Implantés dans le sens d'écoulement, solidement ancrés, avec cuvelage étanche jusqu'aux PHEC." },
          { ref: "3.1.4", usages: USAGES_TOUS, title: "Local technique ou sanitaire lié à l'existant",
            text: "20 m² d'emprise au plus (sauf impossibilité réglementaire), sans occupation permanente, plancher hors PHEC ; " + T_EQUIP + "." },
        ],
      },
      existantes: {
        lead: "Mêmes règles qu'en zone rouge, avec quelques différences signalées ci-dessous.",
        items: [
          { ref: "3.2.5", usages: U_HAB, title: "Extension de l'habitation",
            text: "20 m² d'emprise au plus, une seule fois depuis l'approbation, sans nouveau logement, dans l'ombre hydraulique du bâtiment existant ; " +
              T_PHEC_FLOOR + " (si impossible pour raison fonctionnelle justifiée : niveau refuge adapté) ; " + T_EQUIP + "." },
          { ref: "3.2.17", usages: ["individuelle", "indetermine"], title: "Habitation nécessaire à l'exploitation agricole",
            text: "Extension autorisée avec " + T_PHEC_FLOOR + " (ou niveau refuge adapté si impossibilité fonctionnelle), dans l'ombre hydraulique du bâtiment existant." },
          { ref: "3.2.6", usages: U_ANNEXE, title: "Extension d'une annexe (abri, garage…)",
            text: "20 m² d'emprise au plus, une seule fois, sans habitation, dans l'ombre hydraulique du bâtiment existant ; " + T_EQUIP + "." },
          { ref: "3.2.8", usages: U_ACT, title: "Établissement sensible (enseignement, soin, santé)",
            text: "Capacité d'accueil ou d'hébergement : +10 % au plus (plus strict qu'en zone rouge). Emprise : +20 % au plus (limite du tiers de la parcelle), une seule fois ; " +
              T_PHEC_FLOOR + " ; plan de secours obligatoire." },
          { ref: "3.2.9", usages: U_ACT, title: "ERP, commerce, artisanat, industrie",
            text: "Extension de 20 % de l'emprise au plus (dans la limite du tiers de la parcelle), une seule fois, sans créer d'hébergement ; " + T_PHEC_FLOOR + "." },
          { ref: "3.2.10", usages: U_ACT, title: "Bâtiment de sport ou de loisirs",
            text: "Pas de nouvel hébergement, sauf logement de gardien ; " + T_PHEC_FLOOR + " (sauf impossibilité fonctionnelle avec niveau refuge)." },
          { ref: "3.2.12", usages: U_ACT, title: "Bâtiment agricole",
            text: "Extension mesurée et attenante, sans créer d'hébergement, dans l'ombre hydraulique du bâtiment ; pas de plafond de 20 % ; stockages polluants ou flottants : voir règles générales." },
          { ref: "3.2.1", usages: USAGES_TOUS, title: "Entretien courant",
            text: "Façades, toitures, réparations : autorisés, sans aggraver les risques." },
          { ref: "3.2.3", usages: USAGES_TOUS, title: "Reconstruction après sinistre (hors inondation)",
            text: "À emprise égale ou inférieure, au-dessus des PHEC, sans nouveau logement." },
          { ref: "3.2.4", usages: USAGES_TOUS, title: "Démolition-reconstruction (mise aux normes, modernisation)",
            text: "Au-dessus des PHEC, à emprise égale ou inférieure, sans nouveau logement ; étude d'ensemble au-delà de 200 m². Hors établissements sensibles." },
          { ref: "3.2.13", usages: USAGES_TOUS, title: "Local sanitaire ou technique de mise aux normes",
            text: "Extension de 20 % de l'emprise au plus ; plancher hors PHEC (sauf impossibilité fonctionnelle avec niveau refuge)." },
          { ref: "3.2.15", usages: USAGES_TOUS, title: "Surélévation pour réduire la vulnérabilité",
            text: "Plancher du niveau ajouté au-dessus des PHEC, sans nouveau logement." },
          { ref: "3.2.16", usages: USAGES_TOUS, title: "Changement de destination, aménagements internes",
            text: "Sans nouveau logement ni augmentation de l'emprise ; plancher hors PHEC (sauf impossibilité avec niveau refuge) ; pas de transformation en établissement sensible, hébergement ou habitation." },
        ],
      },
      phec: "À défaut d'isocote sur la carte de zonage, les PHEC sont prises à +0,50 m (aléa faible) ou +1 m (aléa moyen) au-dessus du terrain naturel.",
    },

    Bi: {
      nouvelles: {
        lead:
          "Autorisées sous prescriptions. Restent interdits : création d'établissements sensibles, sous-sols, remblais, " +
          "constructions de secours et stockage de matières dangereuses non protégé.",
        items: [
          { ref: "3.1.2", usages: ["individuelle", "collectif", "activite", "indetermine"], title: "Bâtiment neuf (habitation, activité, ERP)",
            text: T_PHEC_FLOOR.charAt(0).toUpperCase() + T_PHEC_FLOOR.slice(1) +
              " ; implantation dans le sens d'écoulement ou avec transparence hydraulique sous les PHEC (sauf bâtiment moins de 1,5 fois plus long que large et de moins de 200 m² d'emprise) ; plan de secours pour les ERP du 1er groupe." },
          { ref: "3.1.3", usages: U_ANNEXE, title: "Abri de jardin ou garage (annexe légère)",
            text: "Sans habitation ; " + T_EQUIP + "." },
          { ref: "3.1.4", usages: U_ANNEXE, title: "Structure couverte et ouverte",
            text: "Ne pas gêner l'écoulement ni le stockage des eaux." },
          { ref: "3.1.6", usages: U_ANNEXE, title: "Cabanon de jardinage familial",
            text: "Matériaux peu vulnérables à l'eau sous les PHEC." },
          { ref: "3.1.10", usages: U_HAB, title: "Piscine de plein air",
            text: "Margelles au niveau du terrain naturel, ouvrage signalé par un marquage visible au-dessus des PHEC ; équipements techniques protégés." },
          { ref: "3.1.1", usages: U_ACT, title: "Accès de sécurité extérieurs",
            text: "Plates-formes, voiries, escaliers hors d'eau pour évacuer le public, pour les bâtiments recevant du public." },
          { ref: "3.1.7", usages: U_ACT, title: "Bâtiment agricole (activité, stockage, élevage)",
            text: "Dans le sens d'écoulement des eaux ou avec transparence hydraulique sous les PHEC ; " + T_EQUIP + "." },
          { ref: "3.1.8", usages: U_ACT, title: "Serre tunnel démontable",
            text: "Parois relevables pour laisser passer l'eau." },
          { ref: "3.1.5", usages: USAGES_TOUS, title: "Local technique ou sanitaire neuf",
            text: "Sans occupation permanente, plancher hors PHEC (sauf impossibilité fonctionnelle justifiée), sens d'écoulement ou transparence hydraulique ; " + T_EQUIP + "." },
          { ref: "3.1.9", usages: USAGES_TOUS, title: "Cuve ou silo",
            text: "Solidement ancrés ; cuvelage étanche jusqu'aux PHEC pour les matières polluantes." },
        ],
      },
      existantes: {
        lead: "Autorisées sous conditions ; pas de plafond de surface pour les extensions (contrairement aux zones rouge et jaune).",
        items: [
          { ref: "3.2.3", usages: U_HAB, title: "Extension de l'habitation",
            text: T_PHEC_FLOOR.charAt(0).toUpperCase() + T_PHEC_FLOOR.slice(1) +
              " (sauf impossibilité fonctionnelle avec niveau refuge adapté) ; " + T_EQUIP + "." },
          { ref: "3.2.4", usages: U_ANNEXE, title: "Extension d'une annexe (abri, garage…)",
            text: T_EQUIP.charAt(0).toUpperCase() + T_EQUIP.slice(1) + "." },
          { ref: "3.2.6", usages: U_ACT, title: "Établissement sensible (soin, santé, enseignement)",
            text: "Premier plancher et équipements sensibles au-dessus des PHEC ; plan de secours adapté obligatoire." },
          { ref: "3.2.7", usages: U_ACT, title: "ERP, commerce, artisanat, industrie",
            text: T_PHEC_FLOOR.charAt(0).toUpperCase() + T_PHEC_FLOOR.slice(1) + " ; " + T_EQUIP + "." },
          { ref: "3.2.8", usages: U_ACT, title: "Bâtiment de sport ou de loisirs",
            text: T_PHEC_FLOOR.charAt(0).toUpperCase() + T_PHEC_FLOOR.slice(1) + " (sauf impossibilité fonctionnelle avec niveau refuge) ; " + T_EQUIP + "." },
          { ref: "3.2.9", usages: U_ACT, title: "Bâtiment agricole",
            text: T_EQUIP.charAt(0).toUpperCase() + T_EQUIP.slice(1) + " ; stockages polluants ou flottants : voir règles générales." },
          { ref: "3.2.1", usages: USAGES_TOUS, title: "Entretien courant",
            text: "Façades, toitures, réparations : autorisés, sans aggraver les risques." },
          { ref: "3.2.2", usages: USAGES_TOUS, title: "Reconstruction après sinistre (hors inondation)",
            text: "À emprise égale ou inférieure, au-dessus des PHEC, sans nouveau logement." },
          { ref: "3.2.10", usages: USAGES_TOUS, title: "Local sanitaire ou technique de mise aux normes",
            text: "Plancher hors PHEC (sauf impossibilité fonctionnelle justifiée) ; " + T_EQUIP + " ; inondabilité du local à signaler." },
          { ref: "3.2.12", usages: USAGES_TOUS, title: "Surélévation pour réduire la vulnérabilité",
            text: "Plancher du niveau ajouté au-dessus des PHEC, sans aggraver les risques ailleurs." },
          { ref: "3.2.13", usages: USAGES_TOUS, title: "Changement de destination, aménagements internes",
            text: "Sans augmenter l'emprise ni la vulnérabilité ; plancher hors PHEC (sauf impossibilité avec niveau refuge) ; pas de transformation en établissement sensible ; plan de secours pour les ERP du 1er groupe." },
        ],
      },
      phec: "À défaut d'isocote sur la carte de zonage, les PHEC sont prises à +0,50 m (aléa faible) ou +1 m (aléa moyen) au-dessus du terrain naturel.",
    },

    GHi: {
      nouvelles: {
        lead:
          "Autorisées, sauf sous-sols et constructions de secours. Zone de crue historique de la Saune : plus de débordement de référence, " +
          "mais ruissellement et stagnation possibles.",
        items: [
          { ref: "3.1", usages: USAGES_TOUS, title: "Étude géotechnique G2 AVP",
            text: "Obligatoire pour toute construction ou installation nouvelle nécessitant des fondations (affouillements, tassements, érosions)." },
          { ref: "3.2", usages: USAGES_TOUS, title: "Réseaux d'eaux pluviales et d'assainissement",
            text: "Rendus étanches, équipés de clapets anti-retour, tampons verrouillés pour les parties pouvant être mises en charge." },
          { ref: "4", usages: USAGES_TOUS, title: "Recommandation",
            text: "Surélever le premier plancher de 30 cm par rapport au terrain fini." },
        ],
      },
      existantes: {
        lead: "Même régime que pour le neuf : pas de distinction construction nouvelle / existante dans cette zone.",
        items: [
          { ref: "3.1", usages: USAGES_TOUS, title: "Étude géotechnique G2 AVP",
            text: "Avant tout projet d'extension ou de construction nécessitant des fondations (norme NF P 94-500)." },
          { ref: "3.2", usages: USAGES_TOUS, title: "Réseaux d'eaux pluviales et d'assainissement",
            text: "Rendus étanches, équipés de clapets anti-retour, tampons verrouillés." },
          { ref: "4", usages: USAGES_TOUS, title: "Recommandation (extension)",
            text: "Surélever le premier plancher de 30 cm par rapport au terrain fini." },
        ],
      },
      phec: null,
    },
  };

  // Retourne { lead, specific[], common[], phec } pour une zone et un
  // volet ("nouvelles" | "existantes"), ou null si la zone est inconnue
  // (on retombe alors sur le texte `regime` du GeoJSON).
  // `specific` = lignes réservées à certains usages (affichées d'abord),
  // `common` = lignes valables pour tout bâtiment de la zone.
  function travauxReglesPour(zoneCode, usage, volet) {
    const z = TRAVAUX_REGLES[zoneCode];
    if (!z || !z[volet]) return null;
    const rows = z[volet].items.filter((r) => r.usages.includes(usage));
    return {
      lead: z[volet].lead,
      specific: rows.filter((r) => r.usages.length < USAGES_TOUS.length),
      common: rows.filter((r) => r.usages.length === USAGES_TOUS.length),
      phec: z.phec,
    };
  }

  function travauxRowHtml(r) {
    return `<li><strong>${escapeHtml(r.title)}</strong> : ${escapeHtml(r.text)} <span class="travaux-ref">art. ${escapeHtml(r.ref)}</span></li>`;
  }

  function travauxListHtml(rules, usage) {
    let html = `<p class="travaux-lead">${escapeHtml(rules.lead)}</p>`;
    if (usage === "indetermine") {
      html += `<p class="travaux-note">Usage de votre bâtiment non déterminé : les règles d'habitation et d'activité sont toutes deux présentées. Corrigez l'usage ci-dessus pour ne voir que les vôtres.</p>`;
    }
    if (rules.specific.length) {
      html += `<ul class="travaux-list">${rules.specific.map(travauxRowHtml).join("")}</ul>`;
    }
    if (rules.common.length) {
      html += `<p class="travaux-subhead">Pour tout bâtiment de la zone</p><ul class="travaux-list travaux-list-common">${rules.common.map(travauxRowHtml).join("")}</ul>`;
    }
    return html;
  }

  // Sépare le champ `regime` (voir scripts/export_geojson.py) en ses deux
  // volets « Constructions nouvelles » / « Constructions existantes », déjà
  // présents tels quels dans le texte du règlement. Retourne null si le
  // texte ne suit pas ce format (affichage de repli en un seul bloc).
  function splitRegime(regime) {
    if (!regime) return null;
    const MARK_NEUF = "Constructions nouvelles :";
    const MARK_EXIST = "Constructions existantes :";
    const iNeuf = regime.indexOf(MARK_NEUF);
    const iExist = regime.indexOf(MARK_EXIST);
    if (iNeuf === -1 || iExist === -1 || iExist < iNeuf) return null;
    return {
      nouvelles: regime.slice(iNeuf + MARK_NEUF.length, iExist).trim(),
      existantes: regime.slice(iExist + MARK_EXIST.length).trim(),
    };
  }

  /* ----------------------------------------------------------------------
   * 4bis. Correction déclarative du bâtiment (par le visiteur)
   * ----------------------------------------------------------------------
   * Les données publiques (BD TOPO, BDNB) se trompent parfois à l'échelle
   * d'un bâtiment précis (voir docs/METHODOLOGIE.md §3, §8). Un visiteur
   * qui connaît le bâtiment peut préciser deux points ici : la présence
   * d'un étage, et le type d'occupation (avec le nombre de logements).
   * L'outil recalcule alors les obligations liées à la typologie et
   * l'éligibilité FPRNM (docs/METHODOLOGIE.md §6), et les mesures affichées
   * se contextualisent d'elles-mêmes d'après la typologie (classifyUsage) -
   * seule la source change.
   *
   * La correction reste strictement locale (stockage du navigateur,
   * localStorage) : jamais envoyée, jamais partagée avec les autres
   * visiteurs, et sans valeur réglementaire (rappelé dans le panneau).
   * -------------------------------------------------------------------- */

  const OVERRIDES_KEY = "reglo-risques:corrections-batiments:v1";

  function loadOverrides() {
    try {
      return JSON.parse(localStorage.getItem(OVERRIDES_KEY)) || {};
    } catch (e) {
      return {};
    }
  }

  function getOverride(id) {
    if (!id) return null;
    return loadOverrides()[id] || null;
  }

  function saveOverride(id, data) {
    if (!id) return;
    try {
      const all = loadOverrides();
      all[id] = { ...data, updatedAt: new Date().toISOString() };
      localStorage.setItem(OVERRIDES_KEY, JSON.stringify(all));
    } catch (e) {
      // Stockage indisponible (navigation privée, quota...) : la correction
      // s'applique quand même pour l'affichage courant, sans persister.
    }
  }

  function clearOverride(id) {
    if (!id) return;
    try {
      const all = loadOverrides();
      delete all[id];
      localStorage.setItem(OVERRIDES_KEY, JSON.stringify(all));
    } catch (e) {
      /* voir saveOverride */
    }
  }

  // Textes d'éligibilité aux aides (Fonds Barnier), identiques à ceux des
  // données pour les bâtiments classés BD TOPO/BDNB, afin qu'une correction
  // du visiteur affiche exactement le même libellé qu'un bâtiment
  // nativement classé dans la même catégorie. Les règles de travaux, elles,
  // ne sont pas stockées : elles sont recalculées par usage (TRAVAUX_REGLES).
  const CORRECTION_TEXTS = {
    // Taux : art. D. 561-12-7 du Code de l'environnement, 40 % pour les
    // entreprises de moins de 20 salariés depuis le décret n° 2023-338 du
    // 4 mai 2023 (20 % auparavant). Mêmes textes que ELIGIBILITE_A_JOUR dans
    // scripts/export_geojson.py : à modifier ensemble.
    eligibiliteHabitation:
      "Éligible - habitation : Fonds Barnier (FPRNM) à 80 % des travaux prescrits par le PPRi, " +
      "dans la limite de 36 000 € par bien et de 10 % de la valeur vénale, " +
      "sous réserve d'un bien existant avant le 18/04/2016.",
    eligibiliteActivite:
      "Potentiellement éligible - activité : Fonds Barnier (FPRNM) à 40 % des travaux prescrits par le PPRi " +
      "(taux relevé de 20 % à 40 % en mai 2023), dans la limite de 10 % de la valeur vénale, " +
      "si moins de 20 salariés (à vérifier), sous réserve d'un bien existant avant le 18/04/2016.",
    eligibiliteIndeterminee: "Non déterminé - typologie non éligible en l'état ou à qualifier sur site.",
  };

  // Applique une correction déclarative (si elle existe) aux propriétés du
  // bâtiment et recalcule les champs dérivés concernés. Ne modifie jamais
  // l'objet `p` d'origine (issu du GeoJSON) : retourne une copie, ou `p`
  // lui-même si aucune correction n'est active.
  function applyOverride(p, override) {
    if (!override || (!override.etagePresent && !override.typologieCategorie)) return p;

    const eff = { ...p, overridden: true };

    if (override.etagePresent === "Oui" || override.etagePresent === "Non") {
      eff.etagePresent = override.etagePresent;
      eff.etageSource = "déclaré par vous";
    }

    let nbLogements = null;
    const T = CORRECTION_TEXTS;
    if (override.typologieCategorie === "individuelle") {
      eff.typologie = "Maison individuelle";
      eff.typologieSource = "déclaré par vous";
      eff.eligibiliteFprnm = T.eligibiliteHabitation;
      nbLogements = 1;
    } else if (override.typologieCategorie === "collectif") {
      nbLogements = Math.max(2, parseInt(override.nbLogements, 10) || 2);
      eff.typologie = `Logement collectif (${nbLogements} logements)`;
      eff.typologieSource = "déclaré par vous";
      eff.eligibiliteFprnm = T.eligibiliteHabitation;
    } else if (override.typologieCategorie === "activite") {
      eff.typologie = "Entreprise / activité économique";
      eff.typologieSource = "déclaré par vous";
      eff.eligibiliteFprnm = T.eligibiliteActivite;
      nbLogements = 0;
    } else if (override.typologieCategorie === "annexe") {
      eff.typologie = "Annexe (non habitée)";
      eff.typologieSource = "déclaré par vous";
      eff.eligibiliteFprnm = T.eligibiliteIndeterminee;
      nbLogements = 0;
    }
    if (nbLogements !== null) eff.nbLogements = String(nbLogements);

    return eff;
  }

  function renderCorrectionBlock(p, override) {
    const etage = override && override.etagePresent;
    const typo = override && override.typologieCategorie;
    const nbLog = (override && override.nbLogements) || 3;
    const radio = (value, label) => `
      <label class="radio-row">
        <input type="radio" name="correction-etage" value="${value}" ${etage === value ? "checked" : ""}>
        ${escapeHtml(label)}
      </label>`;
    return `
      <details class="correction-block" ${override ? "open" : ""}>
        <summary>✏️ Une erreur ? Corrigez-la pour voir vos obligations</summary>
        <div class="correction-body">
          <p class="text-muted">
            Les données publiques (IGN BD TOPO, BDNB) peuvent se tromper à
            l'échelle d'un bâtiment précis. Si vous le connaissez, indiquez-le
            ici : l'outil recalcule aussitôt la zone refuge et les obligations
            ci-dessous à partir de votre réponse.
          </p>
          <form id="correction-form">
            <fieldset>
              <legend>Ce bâtiment a-t-il un étage ?</legend>
              ${radio("Oui", "Oui")}
              ${radio("Non", "Non, rez-de-chaussée seul")}
              ${radio("", "Je ne sais pas (estimation automatique)")}
            </fieldset>
            <fieldset>
              <legend>Quel type de bâtiment ?</legend>
              <select id="correction-typologie" name="correction-typologie">
                <option value="">Je ne sais pas (typologie automatique)</option>
                <option value="individuelle" ${typo === "individuelle" ? "selected" : ""}>Maison individuelle</option>
                <option value="collectif" ${typo === "collectif" ? "selected" : ""}>Logement collectif (plusieurs logements)</option>
                <option value="activite" ${typo === "activite" ? "selected" : ""}>Local d'activité économique</option>
                <option value="annexe" ${typo === "annexe" ? "selected" : ""}>Annexe non habitée (garage, abri, remise...)</option>
              </select>
            </fieldset>
            <fieldset id="correction-logements-field" ${typo === "collectif" ? "" : "hidden"}>
              <label>Nombre de logements
                <input type="number" id="correction-nb-logements" min="2" max="999" value="${escapeHtml(String(nbLog))}">
              </label>
            </fieldset>
            <div class="correction-actions">
              <button type="submit" class="btn primary">Appliquer ma correction</button>
              ${override ? `<button type="button" id="correction-reset" class="btn">Réinitialiser</button>` : ""}
            </div>
            <p class="text-muted correction-note">
              Enregistré uniquement sur cet appareil, jamais envoyé ni
              partagé. Ne remplace pas une vérification officielle.
            </p>
          </form>
        </div>
      </details>
    `;
  }

  function wireCorrectionBlock(p) {
    const form = panelBody.querySelector("#correction-form");
    if (!form) return;
    const typologieSelect = form.querySelector("#correction-typologie");
    const logementsField = form.querySelector("#correction-logements-field");
    typologieSelect.addEventListener("change", () => {
      logementsField.hidden = typologieSelect.value !== "collectif";
    });
    form.addEventListener("submit", (evt) => {
      evt.preventDefault();
      const checked = form.querySelector('input[name="correction-etage"]:checked');
      const nbLogementsInput = form.querySelector("#correction-nb-logements");
      saveOverride(p.id, {
        etagePresent: (checked && checked.value) || null,
        typologieCategorie: typologieSelect.value || null,
        nbLogements: typologieSelect.value === "collectif" ? nbLogementsInput.value : null,
      });
      renderBuildingPanel(p);
    });
    const resetBtn = form.querySelector("#correction-reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        clearOverride(p.id);
        renderBuildingPanel(p);
      });
    }
  }

  function renderBuildingPanel(p) {
    dismissWelcomeIntro();
    panelCloseBtn.hidden = false;

    if (!p.concerne) {
      panelZoneDot.style.background = "var(--zone-hors)";
      panelTitle.textContent = "Bâtiment hors zonage PPRi";
      panelSubtitle.textContent = "Marcaissonne-Sauneseillonne";
      panelBody.innerHTML = `
        <div class="intro-block">
          <p>
            Ce bâtiment n'est <strong>pas situé dans une zone réglementée</strong>
            par le Plan de Prévention des Risques naturels d'inondation (PPRi)
            « Marcaissonne-Sauneseillonne » sur Quint-Fonsegrives.
          </p>
          <p class="text-muted">
            Cela ne signifie pas une absence totale de risque (ruissellement,
            autres cours d'eau, aléas non cartographiés à cette échelle...).
            Pour une vue complète des risques à cette adresse, consultez
            <a href="https://www.georisques.gouv.fr/" target="_blank" rel="noopener">Géorisques</a>.
          </p>
        </div>
      `;
      return;
    }

    const override = getOverride(p.id);
    const eff = applyOverride(p, override);

    panelZoneDot.style.background = eff.zoneColor;
    panelTitle.textContent = CONFIG.zoneShortNames[eff.zoneCode]
      ? `Zone ${CONFIG.zoneShortNames[eff.zoneCode]}`
      : "Zone réglementée";
    panelSubtitle.textContent = eff.zoneLabel || "";

    // --- Bandeau « Zonage » ---
    const zonageBody = `
      ${badge(CONFIG.zoneShortNames[eff.zoneCode] || eff.zoneCode, eff.zoneColor)}
      <p>Votre bien se situe en <strong>zone ${escapeHtml(CONFIG.zoneShortNames[eff.zoneCode] || eff.zoneCode)}
      (${escapeHtml(eff.zoneCode || "")})</strong> du PPRi « Marcaissonne-Sauneseillonne »${
      eff.zoneLabel ? " : " + escapeHtml(eff.zoneLabel) : ""
    }.</p>
      ${eff.overridden ? `<p class="correction-active-note">✏️ Affichage basé sur votre déclaration ci-dessous.</p>` : ""}
    `;

    // --- Bandeau « Profil de mon bien » (typologie, étage, hauteur + outil
    //     de correction déclarative du visiteur) ---
    const typoSrc = eff.typologieSource ? `Source : ${eff.typologieSource}` : "Source : BD TOPO®";
    const profilChips = [];
    if (eff.etagePresent) {
      profilChips.push(`<div class="figure-chip"><strong>${escapeHtml(eff.etagePresent)}</strong>étage présent</div>`);
    }
    if (hasValue(eff.nbLogements)) {
      profilChips.push(`<div class="figure-chip"><strong>${escapeHtml(String(eff.nbLogements))}</strong>logement(s)</div>`);
    }
    if (hasValue(eff.hauteurM)) {
      profilChips.push(`<div class="figure-chip"><strong>${eff.hauteurM} m</strong>hauteur (BD TOPO)</div>`);
    }
    const profilBody = `
      <p><strong>${escapeHtml(eff.typologie || "Typologie non déterminée")}</strong></p>
      ${profilChips.length ? `<div class="figure-row">${profilChips.join("")}</div>` : ""}
      <p class="text-muted">${escapeHtml(typoSrc)}${eff.etageSource ? " · étage : " + escapeHtml(eff.etageSource) : ""}</p>
      ${renderCorrectionBlock(p, override)}
    `;

    // --- Bandeau « Estimation de mon exposition au risque (inondation) » ---
    // Calculée hors-ligne (TIN des cotes de crue PHE moins MNT sol LiDAR HD
    // au centroïde du bâtiment, voir docs/METHODOLOGIE.md) et déjà présente
    // dans l'export : aucun calcul côté client. Les valeurs négatives ont
    // été ramenées à 0 à l'export (terrain localement plus élevé que la
    // cote de référence) ; hauteurEauNote explique le cas échéant pourquoi.
    let estimationBody;
    if (hasValue(eff.hauteurEauEstimeeM)) {
      const h = parseFloat(eff.hauteurEauEstimeeM);
      // Le texte technique `hauteurEauNote` ("Estimation : cote de référence
      // PHE (...) moins altitude sol LIDAR HD (...)." suivi, selon les cas,
      // d'une phrase d'explication) est scindé : la première phrase est
      // remplacée par le détail du calcul replié ci-dessous ; seule la
      // phrase d'explication éventuelle reste visible.
      const noteMatch = hasValue(eff.hauteurEauNote)
        ? String(eff.hauteurEauNote).match(/^.*?NGF\)\.\s*(.*)$/s)
        : null;
      const noteExtra = noteMatch ? noteMatch[1].trim() : "";
      const fmtM = (v) => parseFloat(v).toFixed(2).replace(".", ",") + " m NGF";
      const detailRows = [];
      if (hasValue(eff.coteReferencePheM)) {
        detailRows.push(`<li>Cote de la crue de référence (PHE) : <strong>${fmtM(eff.coteReferencePheM)}</strong></li>`);
      }
      if (hasValue(eff.altitudeSolLidarHdM)) {
        detailRows.push(`<li>Altitude du terrain (LiDAR HD IGN) : <strong>${fmtM(eff.altitudeSolLidarHdM)}</strong></li>`);
      }
      const detailHtml = detailRows.length
        ? `<details class="calc-detail"><summary>Détail du calcul</summary>
            <ul>${detailRows.join("")}</ul>
            <p class="text-muted">Hauteur estimée = cote de référence moins altitude du terrain. La cote de référence est
            interpolée entre les lignes de cote officielles ; si le résultat est négatif, il est ramené à 0.</p>
          </details>`
        : "";
      estimationBody = `
        <div class="band-estimation-label">Hauteur d'eau estimée au-dessus du terrain, au centre de mon bâtiment</div>
        <div class="band-estimation-figure">${h.toFixed(2).replace(".", ",")} m</div>
        ${noteExtra ? `<p class="text-muted">${escapeHtml(noteExtra)}</p>` : ""}
        <p class="text-muted">Estimation indicative, sans valeur réglementaire : cote de la crue de référence moins
        altitude du terrain.
        <a href="faq.html#hauteur-eau" target="_blank" rel="noopener">Comprendre la méthode</a></p>
        ${detailHtml}
      `;
    } else {
      estimationBody = `<p class="text-muted">Hauteur d'eau non calculée pour ce bâtiment (donnée indisponible, ou terrain localement au-dessus de la cote de référence).</p>`;
    }

    // --- Bandeau « Mesures de protection et d'adaptation » ---
    // Contextualisé selon l'usage du bâtiment (voir classifyUsage /
    // MESURES_4_3 / mesuresRecommandees) : seules les mesures qui peuvent
    // concerner ce type de bâtiment sont affichées, regroupées par caractère
    // obligatoire ou recommandé (clarté visuelle).
    const usage = classifyUsage(eff.typologie);
    const mandatoryBlocks = [];
    const recommendedBlocks = [];

    // §4.2 : étude de vulnérabilité, réservée aux établissements sensibles.
    // Jamais pour une habitation ou une annexe. Pour une activité (ou un
    // usage inconnu), la donnée ne dit pas si l'établissement est sensible :
    // mesure présentée sous condition, avec le détail propre à la zone.
    if ((usage === "activite" || usage === "indetermine") && eff.diagnostic) {
      mandatoryBlocks.push(
        `<div class="measure-block"><h4>🔎 Étude de vulnérabilité <span class="measure-tag">Sous condition</span></h4>` +
          `<p><strong>Uniquement si votre établissement est « sensible »</strong> (enseignement, soin, santé, secours). ` +
          `Ne concerne ni les habitations ni les autres activités.</p>` +
          `<p>${escapeHtml(eff.diagnostic)}</p></div>`
      );
    }

    // §4.3 : obligations pour les biens et activités existants, chacune
    // conditionnée à ce que l'on possède.
    MESURES_4_3.filter((m) => m.usages.includes(usage)).forEach((m) => {
      mandatoryBlocks.push(
        `<div class="measure-block"><h4>${escapeHtml(m.title)}</h4><p>${escapeHtml(m.text)}</p></div>`
      );
    });

    // §4.5 : recommandations (non obligatoires).
    const hauteurEau = hasValue(eff.hauteurEauEstimeeM) ? parseFloat(eff.hauteurEauEstimeeM) : null;
    recommendedBlocks.push(
      `<div class="measure-block"><ul class="measure-list">` +
        mesuresRecommandees(hauteurEau)
          .map((t) => `<li>${escapeHtml(t)}</li>`)
          .join("") +
        `</ul></div>`
    );

    const mesureGroups = [];
    if (mandatoryBlocks.length) {
      mesureGroups.push(`
        <div class="measure-group measure-group-obligatoire">
          <div class="measure-group-head"><span class="measure-group-icon" aria-hidden="true">⚠️</span>Mesures obligatoires</div>
          <p class="measure-group-note">Obligations du chapitre 4 du règlement, valables dans toute la zone inondable,
          selon ce que vous possédez. Leurs délais (6 mois à 5 ans après l'approbation du 18/04/2016) sont échus.</p>
          ${mandatoryBlocks.join("")}
        </div>
      `);
    }
    if (recommendedBlocks.length) {
      mesureGroups.push(`
        <div class="measure-group measure-group-recommandee">
          <div class="measure-group-head"><span class="measure-group-icon" aria-hidden="true">💡</span>Mesures recommandées</div>
          ${recommendedBlocks.join("")}
        </div>
      `);
    }
    if (eff.eligibiliteFprnm) {
      mesureGroups.push(`
        <div class="measure-group measure-group-aides">
          <div class="measure-group-head"><span class="measure-group-icon" aria-hidden="true">💶</span>Aides financières disponibles</div>
          <div class="measure-block"><p>${escapeHtml(eff.eligibiliteFprnm)}</p></div>
        </div>
      `);
    }
    const mesuresBody = mesureGroups.length
      ? mesureGroups.join("")
      : `<p class="text-muted">Aucune mesure spécifique identifiée pour ce bâtiment au-delà des règles générales de travaux ci-dessous.</p>`;

    // --- Bandeau « Règles de travaux applicables à mes projets » ---
    // Le champ `regime` (voir scripts/export_geojson.py) contient déjà le
    // texte du règlement scindé en deux volets (« Constructions nouvelles »
    // / « Constructions existantes ») : splitRegime() les sépare pour un
    // affichage en deux cartes distinctes plutôt qu'un seul bloc de texte.
    let travauxExtraHtml = "";
    if (eff.empriseFiable === "Oui" && (eff.annexeMaxM2 || eff.extensionHebergementM2 || eff.extensionActiviteM2)) {
      const chips = [];
      if (eff.empriseSolM2) {
        chips.push(`<div class="figure-chip"><strong>${eff.empriseSolM2} m²</strong>emprise au sol actuelle</div>`);
      }
      if (eff.annexeMaxM2) {
        chips.push(`<div class="figure-chip"><strong>${eff.annexeMaxM2} m²</strong>annexe autorisée (création)</div>`);
      }
      if (eff.extensionHebergementM2) {
        chips.push(`<div class="figure-chip"><strong>${eff.extensionHebergementM2} m²</strong>extension hébergement</div>`);
      }
      if (eff.extensionActiviteM2) {
        chips.push(`<div class="figure-chip"><strong>${eff.extensionActiviteM2} m²</strong>extension activité (approx.)</div>`);
      } else if (eff.extensionActiviteNote) {
        chips.push(`<div class="figure-chip">Extension activité : voir note</div>`);
      }
      travauxExtraHtml =
        `<div class="figure-row">${chips.join("")}</div>` +
        (eff.extensionActiviteNote ? `<p class="text-muted">${escapeHtml(eff.extensionActiviteNote)}</p>` : "") +
        `<p class="text-muted">Seuils calculés à partir de la géométrie du bâtiment (emprise au sol réelle) ; à confirmer par un professionnel avant tout dépôt de dossier.</p>`;
    } else if (eff.empriseFiable && eff.empriseFiable.startsWith("Non")) {
      travauxExtraHtml = `<p class="text-muted">Emprise au sol trop réduite pour un calcul de seuil fiable à partir des données disponibles (annexe, abri...). Se référer directement au règlement du PPRi.</p>`;
    }

    // Zone refuge : condition d'un projet d'extension (et non mesure sur
    // l'existant), voir le commentaire de classifyUsage.
    const refugeHtml = hasValue(eff.zoneRefuge)
      ? `<p><strong>🛟 Zone refuge (en cas d'extension) :</strong> ${escapeHtml(eff.zoneRefuge)}</p>`
      : "";

    const rulesNeuf = travauxReglesPour(eff.zoneCode, usage, "nouvelles");
    const rulesExist = travauxReglesPour(eff.zoneCode, usage, "existantes");
    const regimeSplit = !rulesNeuf || !rulesExist ? splitRegime(eff.regime) : null;
    let travauxBody;
    if (rulesNeuf && rulesExist) {
      travauxBody = `
        <div class="travaux-card travaux-card-neuf">
          <div class="travaux-card-head"><span class="travaux-icon" aria-hidden="true">🏗️</span>Constructions nouvelles</div>
          ${travauxListHtml(rulesNeuf, usage)}
        </div>
        <div class="travaux-card travaux-card-existant">
          <div class="travaux-card-head"><span class="travaux-icon" aria-hidden="true">🔧</span>Constructions existantes</div>
          ${travauxListHtml(rulesExist, usage)}
          ${refugeHtml}
          ${travauxExtraHtml}
        </div>
        ${rulesExist.phec ? `<p class="measure-group-note">${escapeHtml(rulesExist.phec)} Résumé du chapitre 3 du règlement : en cas de doute, le règlement fait foi.</p>` : `<p class="measure-group-note">Résumé du chapitre 3 du règlement : en cas de doute, le règlement fait foi.</p>`}
      `;
    } else if (regimeSplit) {
      travauxBody = `
        <div class="travaux-card travaux-card-neuf">
          <div class="travaux-card-head"><span class="travaux-icon" aria-hidden="true">🏗️</span>Constructions nouvelles</div>
          <p>${escapeHtml(regimeSplit.nouvelles)}</p>
        </div>
        <div class="travaux-card travaux-card-existant">
          <div class="travaux-card-head"><span class="travaux-icon" aria-hidden="true">🔧</span>Constructions existantes</div>
          <p>${escapeHtml(regimeSplit.existantes)}</p>
          ${refugeHtml}
          ${travauxExtraHtml}
        </div>
      `;
    } else {
      travauxBody = `
        <p>${escapeHtml(eff.regime || "Consultez le règlement du PPRi pour le régime applicable à ce bâtiment.")}</p>
        ${refugeHtml}
        ${travauxExtraHtml}
      `;
    }

    const bands = [
      { id: "zonage", icon: "📍", label: "Zonage", body: zonageBody, open: false },
      { id: "profil", icon: "🏠", label: "Profil de mon bien", body: profilBody, open: false },
      { id: "estimation", icon: "🌊", label: "Estimation de mon exposition au risque (inondation)", body: estimationBody, open: true },
      { id: "mesures", icon: "🛡️", label: "Mesures de protection et d'adaptation concernant mon bien", body: mesuresBody, open: false },
      { id: "travaux", icon: "🏗️", label: "Règles de travaux applicables à mes projets", body: travauxBody, open: false },
    ];

    let html = `<div class="band-accordion">`;
    html += bands
      .map(
        (b) => `
      <details class="band-item band-item-${b.id}" ${b.open ? "open" : ""}>
        <summary class="band-head">
          <span class="band-head-icon" aria-hidden="true">${b.icon}</span>
          <span class="band-head-label">${escapeHtml(b.label)}</span>
          <span class="band-chevron" aria-hidden="true">⌄</span>
        </summary>
        <div class="band-body">${b.body}</div>
      </details>
    `
      )
      .join("");
    html += `</div>`;

    // --- Détails techniques (repliés par défaut ; dépliés d'office pour le
    //     parcours Services techniques, fiche enrichie pour les
    //     techniciens/bureaux d'études) ---
    const techRows = [];
    if (hasValue(eff.zoneCode)) techRows.push(techRow("Code de zone (PPRi)", eff.zoneCode));
    if (hasValue(eff.zonesIntersectees)) techRows.push(techRow("Zones intersectées", eff.zonesIntersectees));
    if (hasValue(eff.refugeCategorie)) techRows.push(techRow("Catégorie zone refuge", eff.refugeCategorie));
    if (hasValue(eff.empriseFiable)) techRows.push(techRow("Fiabilité de l'emprise au sol", eff.empriseFiable));
    if (hasValue(eff.altitudeSolLidarHdM)) techRows.push(techRow("Altitude sol (LiDAR HD)", eff.altitudeSolLidarHdM + " m NGF"));
    if (hasValue(eff.coteReferencePheM)) techRows.push(techRow("Cote de référence PHE", eff.coteReferencePheM + " m NGF"));
    if (hasValue(eff.coteReferenceMethode)) techRows.push(techRow("Méthode de la cote de référence", eff.coteReferenceMethode));
    if (hasValue(eff.distanceIsocoteM)) techRows.push(techRow("Distance à l'isocote (interpolation PHE)", eff.distanceIsocoteM + " m"));
    if (eff.etudeGeotechniqueG2) techRows.push(techRow("Étude géotechnique G2 AVP", "Obligatoire (zone GHi)"));
    if (eff.__centroid) {
      techRows.push(
        techRow("Coordonnées (WGS84)", `${eff.__centroid.lat.toFixed(6)}, ${eff.__centroid.lng.toFixed(6)}`)
      );
    }
    if (hasValue(eff.id)) techRows.push(techRow("Identifiant BD TOPO", eff.id));

    if (techRows.length) {
      html += `
        <details class="tech-details" ${appMode === "services" ? "open" : ""}>
          <summary>Détails techniques (pour élus, techniciens, bureaux d'études)</summary>
          <dl>${techRows.join("")}</dl>
        </details>
      `;
    }

    html += `
      <p class="text-muted" style="margin-top:18px;font-size:0.8rem">
        Ces informations sont calculées automatiquement à partir du règlement du
        PPRi et de données géographiques (IGN BD TOPO), le cas échéant complétées
        par votre déclaration ci-dessus. Elles n'ont pas de valeur
        réglementaire opposable : en cas de doute, contactez le service urbanisme
        de la mairie ou la DDT de la Haute-Garonne. Voir la page
        <a href="mentions-legales.html">mentions légales</a>.
      </p>
    `;

    panelBody.innerHTML = html;
    wireCorrectionBlock(p);
  }

  function techRow(label, value) {
    return `<div class="tech-row"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(String(value))}</dd></div>`;
  }

  // isIntro : true juste après le choix d'un parcours (setMode()) -> carte
  // d'accueil centrée + voile (.panel-welcome-intro), pour une première
  // impression claire. false quand on revient à l'accueil depuis un
  // bâtiment/une zone déjà sélectionné (bouton ✕ du panneau) -> panneau
  // d'accueil classique, ancré, sans voile, pour ne pas réinterrompre
  // l'exploration déjà en cours de la carte.
  function showWelcomePanel(isIntro) {
    panelCloseBtn.hidden = true;
    if (isIntro) {
      panel.classList.add("panel-welcome-intro");
      panelBackdrop.hidden = false;
      requestAnimationFrame(() => panelBackdrop.classList.add("visible"));
    } else {
      dismissWelcomeIntro();
    }

    if (appMode === "services") {
      panelZoneDot.style.background = "var(--mode-services)";
      panelTitle.textContent = "Socle commun : toutes zones inondables";
      panelSubtitle.textContent = "Quint-Fonsegrives - PPRi Marcaissonne-Sauneseillonne";
      panelBody.innerHTML = `
        <div class="intro-block intro-block-hero">
          <div class="intro-hero-icon" aria-hidden="true">🗺️</div>
          <p>
            Cliquez sur une zone du zonage réglementaire (ou directement sur un
            bâtiment) pour afficher le socle commun applicable et ses
            éventuelles exceptions, ou choisissez une zone ci-dessous.
          </p>
        </div>
        <div class="zone-chip-row">
          ${Object.keys(ZONE_META)
            .map(
              (code) =>
                `<button type="button" class="zone-chip" style="background:${ZONE_META[code].color}" data-zone="${code}">Zone ${escapeHtml(
                  ZONE_META[code].label
                )} (${code}) : ${escapeHtml(ZONE_META[code].desc)}</button>`
            )
            .join("")}
        </div>
        <div class="welcome-cta">
          <button type="button" class="btn primary" id="intro-dismiss-btn">🗺️ Explorer la carte</button>
        </div>
      `;
      panelBody.querySelectorAll(".zone-chip").forEach((btn) => {
        btn.addEventListener("click", () => {
          dismissWelcomeIntro();
          renderZonePanel(btn.dataset.zone);
        });
      });
      document.getElementById("intro-dismiss-btn").addEventListener("click", dismissWelcomeIntro);
      return;
    }

    panelZoneDot.style.background = "var(--color-primary)";
    panelTitle.textContent = "Mes obligations face au risque inondation";
    panelSubtitle.textContent = "Quint-Fonsegrives - PPRi Marcaissonne-Sauneseillonne";
    panelBody.innerHTML = `
      <div class="intro-block intro-block-hero">
        <div class="intro-hero-icon" aria-hidden="true">🌊</div>
        <p>
          Cliquez sur un bâtiment sur la carte, ou recherchez une adresse
          ci-dessus, pour connaître les obligations réglementaires liées au
          risque inondation qui s'appliquent à ce bâtiment.
        </p>
        ${
          appMode === "elus"
            ? `<p class="text-muted">Le tableau de bord communal (agrégats, chapitre 4 du règlement) est ouvert dans le panneau en haut à droite.</p>`
            : `<p class="text-muted">
          Cet outil s'adresse aussi bien aux habitants qu'aux gestionnaires
          d'établissements recevant du public (ERP) ou d'activités économiques.
        </p>`
        }
        <div class="welcome-cta">
          <button type="button" class="btn primary" id="intro-dismiss-btn">🗺️ Explorer la carte</button>
          <a class="btn" href="#" id="cta-locate">📍 Me localiser</a>
        </div>
        <div class="welcome-links">
          <a href="glossaire.html">📖 Glossaire</a>
          <a href="faq.html">❓ Questions fréquentes</a>
        </div>
      </div>
    `;
    document.getElementById("intro-dismiss-btn").addEventListener("click", dismissWelcomeIntro);
    document.getElementById("cta-locate").addEventListener("click", (e) => {
      e.preventDefault();
      dismissWelcomeIntro();
      geolocate();
    });
  }

  /* ----------------------------------------------------------------------
   * 5. Recherche d'adresse (API Adresse - Base Adresse Nationale) & géoloc
   * -------------------------------------------------------------------- */

  const searchInput = document.getElementById("search-input");
  const searchResults = document.getElementById("search-results");
  let searchDebounce = null;

  searchInput.addEventListener("input", () => {
    clearTimeout(searchDebounce);
    const q = searchInput.value.trim();
    if (q.length < 3) {
      closeSearchResults();
      return;
    }
    searchDebounce = setTimeout(() => runAddressSearch(q), 300);
  });

  document.getElementById("search-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (searchInput.value.trim().length >= 3) runAddressSearch(searchInput.value.trim());
  });

  function closeSearchResults() {
    searchResults.classList.remove("open");
    searchResults.innerHTML = "";
  }

  async function runAddressSearch(q) {
    try {
      const url =
        "https://api-adresse.data.gouv.fr/search/?q=" +
        encodeURIComponent(q) +
        "&citycode=" +
        CONFIG.codeInsee +
        "&limit=5";
      const res = await fetch(url);
      if (!res.ok) throw new Error("recherche indisponible");
      const data = await res.json();
      renderSearchResults(data.features || []);
    } catch (err) {
      console.warn("Recherche d'adresse indisponible :", err);
      searchResults.innerHTML = `<div style="padding:12px;font-size:0.85rem" class="text-muted">
        Recherche indisponible pour le moment. Vous pouvez cliquer directement sur la carte.
      </div>`;
      searchResults.classList.add("open");
    }
  }

  function renderSearchResults(features) {
    if (!features.length) {
      searchResults.innerHTML = `<div style="padding:12px;font-size:0.85rem" class="text-muted">
        Aucune adresse trouvée sur la commune.
      </div>`;
      searchResults.classList.add("open");
      return;
    }
    searchResults.innerHTML = features
      .map((f, i) => `<button type="button" data-idx="${i}">${escapeHtml(f.properties.label)}</button>`)
      .join("");
    searchResults.classList.add("open");
    searchResults.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        const f = features[Number(btn.dataset.idx)];
        goToPoint(f.geometry.coordinates[1], f.geometry.coordinates[0], f.properties.label);
        closeSearchResults();
        searchInput.value = f.properties.label;
      });
    });
  }

  function goToPoint(lat, lng, label) {
    map.flyTo([lat, lng], 18, { duration: 0.6 });
    const marker = L.marker([lat, lng], { title: label }).addTo(map);
    setTimeout(() => map.removeLayer(marker), 6000);
    tryFindBuildingAt(lat, lng);
  }

  function tryFindBuildingAt(lat, lng) {
    if (!window.turf) return;
    const pt = turf.point([lng, lat]);
    const data = window.__appData;
    if (!data) return;
    const collections = [data.batZone, data.batHors];
    for (const fc of collections) {
      for (const feature of fc.features) {
        try {
          if (turf.booleanPointInPolygon(pt, feature)) {
            const layerMatch = findLeafletLayerById(feature.properties.id);
            if (layerMatch) {
              selectBuilding(layerMatch.layer, layerMatch.feature);
            }
            return;
          }
        } catch (e) {
          /* géométrie invalide isolée : on ignore et continue */
        }
      }
    }
  }

  function findLeafletLayerById(id) {
    let found = null;
    [layers.batiments, layers.horsZone].forEach((group) => {
      group.eachLayer((sub) => {
        sub.eachLayer &&
          sub.eachLayer((leaf) => {
            if (leaf.feature && leaf.feature.properties.id === id) {
              found = { layer: leaf, feature: leaf.feature };
            }
          });
      });
    });
    return found;
  }

  function geolocate() {
    if (!navigator.geolocation) {
      alert("La géolocalisation n'est pas disponible sur cet appareil.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        goToPoint(pos.coords.latitude, pos.coords.longitude, "Ma position");
      },
      () => {
        alert("Impossible d'accéder à votre position. Vérifiez les autorisations de localisation.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  document.getElementById("locate-btn").addEventListener("click", geolocate);

  /* ----------------------------------------------------------------------
   * 6. Légende & bascule des couches
   *
   * La légende est un simple bouton + panneau déroulant en HTML statique
   * (et non un contrôle Leaflet) : elle reste ainsi toujours à côté de la
   * recherche, sans jamais recouvrir le panneau d'information ni la carte,
   * quelle que soit la taille d'écran.
   * -------------------------------------------------------------------- */

  const legendToggle = document.getElementById("legend-toggle");
  const legendBox = document.getElementById("legend-box");

  function setLegendOpen(open) {
    legendBox.classList.toggle("open", open);
    legendToggle.setAttribute("aria-expanded", String(open));
    legendToggle.setAttribute("aria-pressed", String(open));
  }

  legendToggle.addEventListener("click", () => {
    setLegendOpen(!legendBox.classList.contains("open"));
  });

  document.addEventListener("click", (e) => {
    if (!legendBox.classList.contains("open")) return;
    if (e.target === legendToggle || legendBox.contains(e.target)) return;
    setLegendOpen(false);
  });

  const horsToggle = document.getElementById("toggle-horszone");
  const erpToggle = document.getElementById("toggle-erp");
  horsToggle.addEventListener("change", () => {
    if (horsToggle.checked) map.addLayer(layers.horsZone);
    else map.removeLayer(layers.horsZone);
  });
  erpToggle.addEventListener("change", () => {
    if (erpToggle.checked) map.addLayer(layers.erp);
    else map.removeLayer(layers.erp);
  });

  const hauteurEauToggle = document.getElementById("toggle-hauteur-eau");
  if (hauteurEauToggle) {
    hauteurEauToggle.addEventListener("change", () => {
      if (hauteurEauToggle.checked) map.addLayer(layers.hauteurEau);
      else map.removeLayer(layers.hauteurEau);
    });
  }

  /* ----------------------------------------------------------------------
   * 7. Tableau de bord communal (élus, techniciens)
   *
   * Agrégats calculés côté client à partir des GeoJSON déjà chargés (aucune
   * source de données supplémentaire, aucun recalcul serveur). Chaque
   * donnée est une tuile cliquable : elle surligne sur la carte les
   * bâtiments/ERP correspondants et estompe les autres, en réutilisant
   * defaultStyleCache pour revenir au style d'origine à la réinitialisation
   * (même mécanisme que la sélection d'un bâtiment, cf. §4).
   * -------------------------------------------------------------------- */

  const DASHBOARD_HIGHLIGHT_FILL = "#d81b60";
  const DASHBOARD_HIGHLIGHT_STROKE = "#880e4f";

  const DASHBOARD_TILES = [
    {
      id: "erp-en-zone",
      group: "Établissements recevant du public (ERP)",
      layerKey: "erp",
      label: "ERP en zone réglementée PPRi",
      predicate: (p) => p.concerne === true,
    },
    {
      id: "erp-sensibles",
      group: "Établissements recevant du public (ERP)",
      layerKey: "erp",
      label: "… dont établissements sensibles ou stratégiques",
      sub: true,
      predicate: (p) => p.concerne === true && /^Établissement/.test(p.classeVulnerabilite || ""),
    },
    {
      id: "refuge-obligatoire",
      group: "Zone refuge",
      layerKey: "batiments",
      label: "Bâtiments avec obligation de zone refuge",
      predicate: (p) => (p.zoneRefuge || "").startsWith("OBLIGATOIRE"),
    },
    {
      id: "refuge-sans-etage",
      group: "Zone refuge",
      layerKey: "batiments",
      label: "⚠️ … dont sans étage existant (travaux structurels nécessaires)",
      sub: true,
      predicate: (p) => (p.zoneRefuge || "").includes("ATTENTION"),
    },
    {
      id: "typologie-connue",
      group: "Typologie et fiabilité des données",
      layerKey: "batiments",
      // Compte BD TOPO + BDNB confondues (voir docs/METHODOLOGIE.md) : le
      // libellé précédent (« via la BDNB ») ne reflétait que l'une des deux
      // sources alors que le prédicat comptait déjà les deux.
      label: "Typologie connue (BD TOPO ou BDNB)",
      predicate: (p) => hasValue(p.typologieSource),
    },
    {
      id: "typologie-indeterminee",
      group: "Typologie et fiabilité des données",
      layerKey: "batiments",
      label: "Typologie encore indéterminée",
      // !hasValue(typologieSource) plutôt qu'un préfixe sur le libellé
      // `typologie` : plus robuste si le libellé exporté change.
      predicate: (p) => !hasValue(p.typologieSource),
    },
    {
      id: "emprise-non-fiable",
      group: "Typologie et fiabilité des données",
      layerKey: "batiments",
      label: "Emprise trop réduite pour un seuil de travaux fiable",
      predicate: (p) => (p.empriseFiable || "").startsWith("Non"),
    },
    {
      id: "fprnm-indetermine",
      group: "Éligibilité Fonds Barnier (FPRNM)",
      layerKey: "batiments",
      label: "Éligibilité non déterminée",
      predicate: (p) => (p.eligibiliteFprnm || "").startsWith("Non déterminé"),
    },
  ];

  const ZONE_CSS_VAR = {
    Bi: "--zone-bleue",
    Ji: "--zone-jaune",
    Ri: "--zone-rouge",
    GHi: "--zone-grise-hachuree",
    Pi: "--zone-pourpre",
  };

  const dashboardToggle = document.getElementById("dashboard-toggle");
  const dashboardBox = document.getElementById("dashboard-box");
  const dashboardGroups = document.getElementById("dashboard-groups");
  const dashboardActiveFilter = document.getElementById("dashboard-active-filter");
  const dashboardActiveFilterLabel = document.getElementById("dashboard-active-filter-label");
  const dashboardResetBtn = document.getElementById("dashboard-reset-btn");

  const dashboardTileIndex = new Map();
  let dashboardActiveTileId = null;
  let dashboardActiveLayerKey = null;

  // Repères temporaires (« radar ») affichés au moment du clic sur une
  // tuile : à l'échelle communale, un bâtiment surligné reste un minuscule
  // polygone, difficile à repérer d'un coup d'œil. Un cercle de taille
  // fixe en pixels (donc toujours visible, quel que soit le zoom), qui
  // clignote quelques secondes puis disparaît, attire l'œil sans polluer
  // durablement la carte (le bâtiment reste surligné en continu, lui).
  const dashboardBeacons = L.layerGroup().addTo(map);
  let dashboardBeaconTimers = [];

  function clearDashboardBeacons() {
    dashboardBeaconTimers.forEach((t) => clearTimeout(t));
    dashboardBeaconTimers = [];
    dashboardBeacons.clearLayers();
  }

  function spawnDashboardBeacon(latlng) {
    const beacon = L.circleMarker(latlng, {
      radius: 16,
      color: DASHBOARD_HIGHLIGHT_STROKE,
      weight: 2,
      fillColor: DASHBOARD_HIGHLIGHT_FILL,
      fillOpacity: 0.5,
      opacity: 0.9,
      interactive: false,
      className: "dashboard-beacon",
    }).addTo(dashboardBeacons);
    dashboardBeaconTimers.push(setTimeout(() => dashboardBeacons.removeLayer(beacon), 2600));
  }

  // Les ERP sont déjà des points (contrairement aux bâtiments) : on fait
  // clignoter le marqueur lui-même plutôt que de superposer un repère.
  function pulseMarker(leaf) {
    if (!leaf._path) return;
    leaf._path.classList.remove("dashboard-beacon");
    // Force un reflow pour pouvoir relancer l'animation CSS si elle vient
    // déjà de jouer sur ce même élément (ex. deux clics rapprochés).
    void leaf._path.offsetWidth;
    leaf._path.classList.add("dashboard-beacon");
  }

  function setDashboardOpen(open) {
    dashboardBox.classList.toggle("open", open);
    dashboardToggle.setAttribute("aria-expanded", String(open));
    dashboardToggle.setAttribute("aria-pressed", String(open));
  }

  dashboardToggle.addEventListener("click", () => {
    setDashboardOpen(!dashboardBox.classList.contains("open"));
  });

  document.addEventListener("click", (e) => {
    if (!dashboardBox.classList.contains("open")) return;
    if (e.target === dashboardToggle || dashboardBox.contains(e.target)) return;
    setDashboardOpen(false);
  });

  function eachFeatureLayer(layerGroup, fn) {
    layerGroup.eachLayer((geoLayer) => {
      if (geoLayer.eachLayer) geoLayer.eachLayer(fn);
    });
  }

  function countMatches(features, predicate) {
    let n = 0;
    for (const f of features) if (predicate(f.properties)) n += 1;
    return n;
  }

  function tileHtml(id, label, count, sub) {
    return `
      <button type="button" class="dashboard-tile${sub ? " sub" : ""}" data-tile-id="${id}" aria-pressed="false">
        <span class="dashboard-tile-count">${count}</span>
        <span class="dashboard-tile-label">${escapeHtml(label)}</span>
      </button>
    `;
  }

  function initDashboard() {
    const data = window.__appData;
    if (!data) return;

    const groupsHtml = [];
    const seenGroups = new Set();

    DASHBOARD_TILES.forEach((tile) => {
      dashboardTileIndex.set(tile.id, tile);
      if (seenGroups.has(tile.group)) return;
      seenGroups.add(tile.group);
      const tilesOfGroup = DASHBOARD_TILES.filter((t) => t.group === tile.group);
      const rows = tilesOfGroup
        .map((t) => {
          const features = t.layerKey === "erp" ? data.erp.features : data.batZone.features;
          return tileHtml(t.id, t.label, countMatches(features, t.predicate), t.sub);
        })
        .join("");
      groupsHtml.push(`<div class="dashboard-group"><h4>${escapeHtml(tile.group)}</h4>${rows}</div>`);
    });

    // Répartition par zone réglementaire : générée depuis CONFIG.zoneOrder
    // plutôt que déclarée dans DASHBOARD_TILES (une tuile par zone).
    const zoneRows = CONFIG.zoneOrder
      .map((zoneCode) => {
        const tileId = `zone-${zoneCode}`;
        dashboardTileIndex.set(tileId, {
          id: tileId,
          layerKey: "batiments",
          predicate: (p) => p.zoneCode === zoneCode,
        });
        const count = countMatches(data.batZone.features, (p) => p.zoneCode === zoneCode);
        return `
          <button type="button" class="dashboard-tile dashboard-tile-zone" data-tile-id="${tileId}" aria-pressed="false">
            <span class="legend-swatch" style="background:var(${ZONE_CSS_VAR[zoneCode]})"></span>
            <span class="dashboard-tile-label">${escapeHtml(CONFIG.zoneShortNames[zoneCode])}</span>
            <span class="dashboard-tile-count">${count}</span>
          </button>
        `;
      })
      .join("");
    groupsHtml.push(`<div class="dashboard-group"><h4>Bâtiments par zone réglementaire</h4>${zoneRows}</div>`);

    dashboardGroups.innerHTML = groupsHtml.join("");
    dashboardGroups.querySelectorAll(".dashboard-tile").forEach((btn) => {
      btn.addEventListener("click", () => toggleDashboardFilter(btn.dataset.tileId));
    });

    // --- Statistiques de synthèse (bandeau du haut, espace Élus & collectivités) ---
    const total = data.batZone.features.length;
    const avecEau = countMatches(
      data.batZone.features,
      (p) => hasValue(p.hauteurEauEstimeeM) && parseFloat(p.hauteurEauEstimeeM) > 0
    );
    const indet = countMatches(data.batZone.features, (p) => !hasValue(p.typologieSource));
    const zoneLine = CONFIG.zoneOrder
      .map((z) => ({ z, n: countMatches(data.batZone.features, (p) => p.zoneCode === z) }))
      .filter((x) => x.n > 0)
      .map((x) => `${x.z} ${x.n}`)
      .join(" · ");
    const statsBox = document.getElementById("dashboard-stats");
    if (statsBox) {
      statsBox.innerHTML = `
        <div class="dashboard-stat"><strong>${total}</strong><span>bâtiments concernés par le PPRi</span></div>
        <div class="dashboard-stat"><strong>${avecEau}</strong><span>avec hauteur d'eau estimée &gt; 0</span></div>
        <div class="dashboard-stat"><strong>${escapeHtml(zoneLine)}</strong><span>bâtiments par zone réglementaire</span></div>
        <div class="dashboard-stat"><strong>${indet}</strong><span>typologie indéterminée</span></div>
      `;
    }

    // --- Obligations de la commune (chapitre 4 du règlement) ---
    const chapitre4Box = document.getElementById("dashboard-chapitre4");
    if (chapitre4Box) {
      chapitre4Box.innerHTML = OBLIGATIONS_COLLECTIVITE.map(
        (item) => `
        <div class="chapitre4-card">
          <div class="chapitre4-head">
            <span class="chapitre4-title">${escapeHtml(item.code)} · ${escapeHtml(item.title)}</span>
            <span class="chapitre4-delai">${escapeHtml(item.delai)}</span>
          </div>
          <p>${escapeHtml(item.text)}</p>
          <div class="chapitre4-ref">Règlement PPRi, §${escapeHtml(item.code)} · public : ${escapeHtml(item.public)}</div>
        </div>
      `
      ).join("");
    }
  }

  function toggleDashboardFilter(tileId) {
    if (dashboardActiveTileId === tileId) {
      clearDashboardFilter();
      return;
    }
    const tile = dashboardTileIndex.get(tileId);
    if (!tile) return;
    applyDashboardFilter(tile);
  }

  function restoreLayerStyles(layerKey) {
    eachFeatureLayer(layers[layerKey], (leaf) => {
      const original = defaultStyleCache.get(leaf);
      if (original) leaf.setStyle(original);
      if (leaf.setRadius) leaf.setRadius(7);
    });
  }

  function applyDashboardFilter(tile) {
    clearSelection();
    clearDashboardBeacons();
    if (dashboardActiveLayerKey && dashboardActiveLayerKey !== tile.layerKey) {
      restoreLayerStyles(dashboardActiveLayerKey);
    }

    // Un filtre doit toujours être visible : si la couche ERP a été
    // masquée depuis la légende, on la réaffiche (les bâtiments n'ont pas
    // ce problème, ils n'ont pas de case à cocher dédiée).
    if (tile.layerKey === "erp" && !map.hasLayer(layers.erp)) {
      map.addLayer(layers.erp);
      erpToggle.checked = true;
    }

    let matchCount = 0;
    let combined = L.latLngBounds([]);
    const matched = [];
    eachFeatureLayer(layers[tile.layerKey], (leaf) => {
      if (tile.predicate(leaf.feature.properties)) {
        matchCount += 1;
        leaf.setStyle({
          color: DASHBOARD_HIGHLIGHT_STROKE,
          weight: 2,
          fillColor: DASHBOARD_HIGHLIGHT_FILL,
          fillOpacity: 0.9,
          opacity: 1,
        });
        if (leaf.setRadius) leaf.setRadius(9);
        if (leaf.bringToFront) leaf.bringToFront();
        if (leaf.getBounds) {
          const bounds = leaf.getBounds();
          combined.extend(bounds);
          matched.push({ centroid: bounds.getCenter() });
        } else {
          combined.extend(leaf.getLatLng());
          matched.push({ marker: leaf });
        }
      } else {
        leaf.setStyle({ opacity: 0.12, fillOpacity: 0.06 });
        if (leaf.setRadius) leaf.setRadius(5);
      }
    });

    dashboardActiveTileId = tile.id;
    dashboardActiveLayerKey = tile.layerKey;

    dashboardGroups.querySelectorAll(".dashboard-tile").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.tileId === tile.id));
    });

    dashboardActiveFilterLabel.textContent =
      matchCount > 1 ? `${matchCount} éléments surlignés sur la carte` : `${matchCount} élément surligné sur la carte`;
    dashboardActiveFilter.hidden = false;

    // Le clignotement démarre une fois la carte stabilisée sur les
    // éléments trouvés (sinon les repères se dessinent pendant le
    // recentrage et paraissent décalés). Sans recentrage nécessaire
    // (bounds déjà invalides ou vue inchangée), on le déclenche tout de
    // suite.
    const spawnBeacons = () => {
      matched.forEach((m) => (m.centroid ? spawnDashboardBeacon(m.centroid) : pulseMarker(m.marker)));
    };
    if (combined.isValid()) {
      map.once("moveend", spawnBeacons);
      map.flyToBounds(combined, { padding: [48, 48], maxZoom: 17, duration: 0.6 });
    } else {
      spawnBeacons();
    }
  }

  function clearDashboardFilter() {
    if (dashboardActiveLayerKey) restoreLayerStyles(dashboardActiveLayerKey);
    clearDashboardBeacons();
    dashboardActiveTileId = null;
    dashboardActiveLayerKey = null;
    dashboardGroups.querySelectorAll(".dashboard-tile").forEach((btn) => btn.setAttribute("aria-pressed", "false"));
    dashboardActiveFilter.hidden = true;
  }

  dashboardResetBtn.addEventListener("click", clearDashboardFilter);

  document.addEventListener("app:data-ready", initDashboard);

  /* ----------------------------------------------------------------------
   * Menu mobile
   * -------------------------------------------------------------------- */
  const menuToggle = document.getElementById("menu-toggle");
  const mobileNav = document.getElementById("mobile-nav");
  if (menuToggle && mobileNav) {
    menuToggle.addEventListener("click", () => {
      const open = mobileNav.classList.toggle("open");
      menuToggle.setAttribute("aria-expanded", String(open));
    });
  }

  /* ----------------------------------------------------------------------
   * Démarrage
   * -------------------------------------------------------------------- */
  // Les données sont chargées dès l'arrivée sur l'écran d'accueil (avant
  // tout choix de parcours) : la carte est prête dès que l'utilisateur
  // choisit Habitants, Élus & collectivités ou Services techniques
  // (setMode), sans attente supplémentaire.
  init();
})();
