(() => {
  const PHOTO_API_ENDPOINT = "/api/room-estimate";
  const ACCEPT_ATTR = "image/*,.heic,.heif,.heics,.heifs,image/heic,image/heif,image/heic-sequence,image/heif-sequence";
  const INPUT_IDS = [
    "customerName",
    "customerEmail",
    "propertyAddress",
    "squareFeet",
    "yearBuilt",
    "stories",
    "localMarket",
    "foundation",
    "basementFinish",
    "roofMaterial",
    "roofComplexity",
    "exteriorFinish",
    "garageSize",
    "porchDeck",
    "siteAccess",
    "finishQuality",
    "kitchenPackage",
    "bathPackage",
    "kitchenCount",
    "fullBaths",
    "halfBaths",
    "flooringPackage",
    "windowPackage",
    "millworkPackage",
    "fireplaces",
    "specialFeatures",
    "updatesKnown",
    "agentReview",
    "agentNotes",
  ];

  const photoAreas = [
    {
      id: "frontExterior",
      name: "Front exterior",
      description: "Use the front elevation to validate roof shape, facade, windows, entry package, and attached garage complexity.",
      recommended: true,
    },
    {
      id: "rearExterior",
      name: "Rear or side exterior",
      description: "Helpful for porches, decks, walkout basements, dormers, roof depth, and attached outdoor structures.",
      recommended: true,
    },
    {
      id: "kitchen",
      name: "Kitchen",
      description: "Often the single biggest finish driver in a home rebuild estimate.",
      recommended: true,
    },
    {
      id: "primaryBath",
      name: "Primary bathroom",
      description: "Helpful for tile, vanities, glass, plumbing fixtures, and specialty bath finishes.",
      recommended: true,
    },
    {
      id: "livingArea",
      name: "Main living area",
      description: "Use this to validate flooring, trim package, ceilings, built-ins, and finish level.",
      recommended: false,
    },
  ];

  const baseRates = { economy: 128, standard: 156, updated: 188, premium: 232, luxury: 305 };
  const localMarketFactors = { stable: 0.95, standard: 1, metro: 1.08, high: 1.18, surge: 1.28 };
  const storyFactors = { 1: 1, 2: 1.03, 3: 1.08 };
  const foundationCosts = { slab: 0, crawl: 14000, basement: 38000, walkout: 52000 };
  const basementFinishCosts = { none: 0, unfinished: 0, partial: 24000, full: 54000 };
  const roofMaterialCosts = { asphalt: 0, metal: 17000, tile: 36000, slate: 52000 };
  const roofComplexityCosts = { simple: 0, moderate: 11000, complex: 28000 };
  const exteriorRates = { vinyl: 0, fiber: 9, brick: 18, masonry: 32 };
  const garageCosts = { none: 0, 1: 18000, 2: 34000, 3: 56000 };
  const porchCosts = { minimal: 4000, standard: 14000, expanded: 28000, custom: 52000 };
  const accessCosts = { easy: 0, moderate: 9000, difficult: 24000 };
  const kitchenCosts = { basic: 16000, standard: 35000, premium: 65000, luxury: 110000 };
  const bathCosts = { basic: 8500, standard: 17000, premium: 31000, luxury: 52000 };
  const flooringRates = { basic: 4, mixed: 9, hardwood: 16, stone: 24 };
  const windowCosts = { basic: 0, updated: 12000, premium: 32000, custom: 70000 };
  const millworkCosts = { basic: 0, enhanced: 16000, custom: 48000 };
  const specialFeatureCosts = { none: 0, moderate: 18000, multiple: 42000, extreme: 90000 };
  const updatesScore = { exact: 10, estimated: 4, rough: -4 };
  const finishScores = { economy: 1, standard: 2, updated: 3, premium: 4, luxury: 5 };
  const aiQualityScores = { basic: 1, standard: 2, updated: 3, premium: 4, luxury: 5, custom: 5 };
  const state = {
    areas: Object.fromEntries(
      photoAreas.map((area) => [
        area.id,
        { files: [], analysis: null, status: "idle", error: "" },
      ])
    ),
    latestEstimate: null,
  };

  const elements = {};

  document.addEventListener("DOMContentLoaded", init);

  function init() {
    INPUT_IDS.forEach((id) => {
      elements[id] = document.getElementById(id);
    });

    elements.photoAreaGrid = document.getElementById("photoAreaGrid");
    elements.estimateBtn = document.getElementById("estimateBtn");
    elements.analyzePhotosBtn = document.getElementById("analyzePhotosBtn");
    elements.printBtn = document.getElementById("printBtn");
    elements.pdfBtn = document.getElementById("pdfBtn");

    renderPhotoAreas();
    bindGlobalEvents();
    updateEstimate();
  }

  function bindGlobalEvents() {
    INPUT_IDS.forEach((id) => {
      const node = elements[id];
      if (!node) {
        return;
      }
      node.addEventListener("input", updateEstimate);
      node.addEventListener("change", updateEstimate);
    });

    elements.estimateBtn?.addEventListener("click", updateEstimate);
    elements.analyzePhotosBtn?.addEventListener("click", analyzeAllReadyAreas);
    elements.printBtn?.addEventListener("click", printEstimate);
    elements.pdfBtn?.addEventListener("click", downloadPdf);
  }

  function currency(value) {
    const amount = Number.isFinite(value) ? value : 0;
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(amount);
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function roundToNearest(value, increment) {
    return Math.round(value / increment) * increment;
  }

  function readNumber(id, fallback = 0) {
    const raw = elements[id]?.value;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function getInputs() {
    return {
      customerName: elements.customerName?.value.trim() || "",
      customerEmail: elements.customerEmail?.value.trim() || "",
      propertyAddress: elements.propertyAddress?.value.trim() || "",
      squareFeet: Math.max(0, readNumber("squareFeet")),
      yearBuilt: Math.max(0, readNumber("yearBuilt")),
      stories: elements.stories?.value || "2",
      localMarket: elements.localMarket?.value || "standard",
      foundation: elements.foundation?.value || "basement",
      basementFinish: elements.basementFinish?.value || "partial",
      roofMaterial: elements.roofMaterial?.value || "asphalt",
      roofComplexity: elements.roofComplexity?.value || "moderate",
      exteriorFinish: elements.exteriorFinish?.value || "fiber",
      garageSize: elements.garageSize?.value || "2",
      porchDeck: elements.porchDeck?.value || "standard",
      siteAccess: elements.siteAccess?.value || "easy",
      finishQuality: elements.finishQuality?.value || "updated",
      kitchenPackage: elements.kitchenPackage?.value || "standard",
      bathPackage: elements.bathPackage?.value || "standard",
      kitchenCount: Math.max(1, readNumber("kitchenCount", 1)),
      fullBaths: Math.max(0, readNumber("fullBaths", 2)),
      halfBaths: Math.max(0, readNumber("halfBaths", 1)),
      flooringPackage: elements.flooringPackage?.value || "mixed",
      windowPackage: elements.windowPackage?.value || "updated",
      millworkPackage: elements.millworkPackage?.value || "enhanced",
      fireplaces: Math.max(0, readNumber("fireplaces", 1)),
      specialFeatures: elements.specialFeatures?.value || "moderate",
      updatesKnown: elements.updatesKnown?.value || "estimated",
      agentReview: elements.agentReview?.value || "smart",
      agentNotes: elements.agentNotes?.value.trim() || "",
    };
  }

  function computeManualEstimate(inputs) {
    if (inputs.squareFeet <= 0) {
      return {
        manualEstimate: 0,
        breakdown: [],
      };
    }

    const baseRate = baseRates[inputs.finishQuality] || baseRates.updated;
    const localFactor = localMarketFactors[inputs.localMarket] || 1;
    const storyFactor = storyFactors[inputs.stories] || 1;
    const shell = inputs.squareFeet * baseRate * localFactor * storyFactor;
    const exterior = inputs.squareFeet * (exteriorRates[inputs.exteriorFinish] || 0);
    const foundation = foundationCosts[inputs.foundation] || 0;
    const basement = basementFinishCosts[inputs.basementFinish] || 0;
    const roof = (roofMaterialCosts[inputs.roofMaterial] || 0) + (roofComplexityCosts[inputs.roofComplexity] || 0);
    const garage = garageCosts[inputs.garageSize] || 0;
    const porch = porchCosts[inputs.porchDeck] || 0;
    const access = accessCosts[inputs.siteAccess] || 0;
    const kitchens = (kitchenCosts[inputs.kitchenPackage] || 0) * inputs.kitchenCount;
    const baths = (bathCosts[inputs.bathPackage] || 0) * (inputs.fullBaths + inputs.halfBaths * 0.45);
    const flooring = inputs.squareFeet * (flooringRates[inputs.flooringPackage] || 0);
    const windows = windowCosts[inputs.windowPackage] || 0;
    const millwork = millworkCosts[inputs.millworkPackage] || 0;
    const fireplaces = inputs.fireplaces * 8500;
    const special = specialFeatureCosts[inputs.specialFeatures] || 0;

    let ageFactor = 1;
    if (inputs.yearBuilt && inputs.yearBuilt < 1950) {
      ageFactor = 1.1;
    } else if (inputs.yearBuilt && inputs.yearBuilt < 1980) {
      ageFactor = 1.06;
    } else if (inputs.yearBuilt && inputs.yearBuilt > 2018) {
      ageFactor = 0.98;
    }

    const subtotal =
      shell +
      exterior +
      foundation +
      basement +
      roof +
      garage +
      porch +
      access +
      kitchens +
      baths +
      flooring +
      windows +
      millwork +
      fireplaces +
      special;

    const manualEstimate = roundToNearest(subtotal * ageFactor, 500);
    return {
      manualEstimate,
      breakdown: [
        ["Base dwelling shell", shell],
        ["Foundation and basement", foundation + basement],
        ["Roof and roof complexity", roof],
        ["Exterior finish package", exterior],
        ["Attached garage and porches", garage + porch],
        ["Kitchen and bath finishes", kitchens + baths],
        ["Flooring and trim package", flooring + millwork],
        ["Windows, fireplaces, and custom features", windows + fireplaces + special],
        ["Site access and setup pressure", access],
      ].filter(([, value]) => value > 0),
    };
  }

  function computeAiState(inputs, manualEstimate) {
    const analyzed = photoAreas
      .map((area) => ({
        meta: area,
        ...state.areas[area.id],
      }))
      .filter((area) => area.analysis);

    const observedTotal = analyzed.reduce(
      (sum, area) =>
        sum +
        area.analysis.components.reduce((componentSum, component) => componentSum + (component.estimatedValue || 0), 0),
      0
    );

    const selectedFinishScore = finishScores[inputs.finishQuality] || 3;
    const qualityValues = analyzed
      .map((area) => aiQualityScores[(area.analysis.qualitySignal || "").toLowerCase()] || 0)
      .filter(Boolean);
    const averageQualityScore =
      qualityValues.length > 0
        ? qualityValues.reduce((sum, value) => sum + value, 0) / qualityValues.length
        : selectedFinishScore;
    const difference = Math.max(0, averageQualityScore - selectedFinishScore);
    const upliftFactor = 1 + difference * 0.04 + (observedTotal > 140000 && inputs.specialFeatures === "none" ? 0.03 : 0);
    const photoAdjustedEstimate = roundToNearest(manualEstimate * upliftFactor, 500);

    return {
      analyzed,
      observedTotal: roundToNearest(observedTotal, 100),
      averageQualityScore,
      upliftFactor,
      photoAdjustedEstimate,
      missingRecommended: photoAreas
        .filter((area) => area.recommended && !state.areas[area.id].analysis)
        .map((area) => area.name),
    };
  }

  function calculateConfidence(inputs, aiState) {
    let score = 60;

    if (inputs.propertyAddress) score += 6;
    if (inputs.squareFeet > 0) score += 6;
    if (inputs.yearBuilt > 0) score += 4;
    if (inputs.kitchenCount > 0) score += 3;
    if (inputs.fullBaths + inputs.halfBaths > 0) score += 3;
    score += updatesScore[inputs.updatesKnown] || 0;
    score += Math.min(20, aiState.analyzed.length * 4);

    if (inputs.squareFeet > 4500) score -= 6;
    if (inputs.squareFeet > 6500) score -= 4;
    if (inputs.yearBuilt && inputs.yearBuilt < 1950) score -= 8;
    else if (inputs.yearBuilt && inputs.yearBuilt < 1980) score -= 4;
    if (inputs.siteAccess === "difficult") score -= 5;
    if (inputs.localMarket === "surge") score -= 4;
    if (inputs.specialFeatures === "multiple") score -= 4;
    if (inputs.specialFeatures === "extreme") score -= 8;
    if (inputs.finishQuality === "luxury") score -= 6;

    const finalScore = clamp(Math.round(score), 35, 95);
    let level = "low";
    if (finalScore >= 85) {
      level = "high";
    } else if (finalScore >= 70) {
      level = "medium";
    }

    return {
      score: finalScore,
      level,
    };
  }

  function calculateEstimate() {
    const inputs = getInputs();
    const manual = computeManualEstimate(inputs);
    const aiState = computeAiState(inputs, manual.manualEstimate);
    const confidence = calculateConfidence(inputs, aiState);
    const recommended = Math.max(manual.manualEstimate, aiState.photoAdjustedEstimate);
    const spread = confidence.level === "high" ? 0.08 : confidence.level === "medium" ? 0.12 : 0.18;
    const rangeLow = roundToNearest(recommended * (1 - spread), 500);
    const rangeHigh = roundToNearest(recommended * (1 + spread), 500);

    const reviewRequired =
      inputs.agentReview === "always" ||
      (inputs.agentReview === "smart" &&
        (confidence.level === "low" ||
          inputs.finishQuality === "luxury" ||
          inputs.specialFeatures === "extreme" ||
          inputs.squareFeet > 5000 ||
          (inputs.yearBuilt && inputs.yearBuilt < 1950))) ||
      (inputs.agentReview === "light" && confidence.level === "low");

    const warnings = [];
    if (!inputs.propertyAddress) {
      warnings.push("Add the property address so the report is tied to the exact home and easier to revisit with the customer.");
    }
    if (!inputs.squareFeet) {
      warnings.push("Add the living area square footage to generate a reliable rebuild estimate.");
    }
    if (inputs.updatesKnown === "rough") {
      warnings.push("Some updates are based on rough assumptions. Verify roof, kitchen, bath, window, and flooring upgrades before binding.");
    }
    if (aiState.missingRecommended.length > 0) {
      warnings.push(`Recommended photo views still missing: ${aiState.missingRecommended.join(", ")}.`);
    }
    if (inputs.yearBuilt && inputs.yearBuilt < 1980) {
      warnings.push("Older homes often need added review for plaster, custom framing details, code upgrades, and hidden rebuild complexity.");
    }
    if (inputs.specialFeatures === "multiple" || inputs.specialFeatures === "extreme" || inputs.finishQuality === "luxury") {
      warnings.push("Custom or luxury features are present. A carrier-grade replacement cost review is still recommended.");
    }
    if (reviewRequired) {
      warnings.push("Agent review recommended before using this as a final dwelling limit.");
    }

    const reviewHeadline = reviewRequired ? "Agent review recommended" : "Good consumer-ready starting point";
    const reviewMessage = reviewRequired
      ? "The estimate is usable, but the home has enough uncertainty or complexity that an agent should confirm materials, updates, and local rebuild assumptions."
      : "The details provided create a solid starting estimate. Review local labor conditions and any unusual features before finalizing coverage.";

    return {
      inputs,
      manualEstimate: manual.manualEstimate,
      photoAdjustedEstimate: aiState.photoAdjustedEstimate,
      recommendedEstimate: recommended,
      rangeLow,
      rangeHigh,
      breakdown: manual.breakdown,
      warnings,
      confidence,
      reviewHeadline,
      reviewMessage,
      aiState,
      reviewRequired,
      updatedAt: new Date(),
    };
  }

  function updateEstimate() {
    const result = calculateEstimate();
    state.latestEstimate = result;
    renderEstimate(result);
  }

  function renderEstimate(result) {
    const coverageSummary =
      result.inputs.squareFeet <= 0
        ? "Enter the home's living area square footage to start the rebuild estimate, then add photos to strengthen the result."
        : result.aiState.analyzed.length > 0
        ? `Manual rebuild assumptions point to ${currency(result.manualEstimate)}. Photo validation supports a stronger working limit of ${currency(result.recommendedEstimate)} based on the visible finish level and attached features that were analyzed.`
        : `Manual rebuild assumptions point to ${currency(result.recommendedEstimate)}. Add photos of the exterior, kitchen, and primary bath to strengthen the confidence level and report detail.`;

    const chipRow = document.getElementById("chipRow");
    chipRow.innerHTML = `
      <div class="chip ${result.confidence.level}">Confidence ${result.confidence.level}</div>
      <div class="chip">Score ${result.confidence.score}/100</div>
      <div class="chip">${result.reviewHeadline}</div>
    `;

    document.getElementById("coverageAmount").textContent = currency(result.recommendedEstimate);
    document.getElementById("coverageRange").textContent = `${currency(result.rangeLow)} - ${currency(result.rangeHigh)} rebuild range`;
    document.getElementById("coverageSummary").textContent = coverageSummary;
    document.getElementById("manualEstimate").textContent = currency(result.manualEstimate);
    document.getElementById("photoAdjustedEstimate").textContent = currency(result.photoAdjustedEstimate);
    document.getElementById("aiObservedTotal").textContent = currency(result.aiState.observedTotal);
    document.getElementById("analyzedAreaCount").textContent = String(result.aiState.analyzed.length);
    document.getElementById("heroEstimate").textContent = currency(result.recommendedEstimate);
    document.getElementById("heroConfidence").textContent =
      result.confidence.level.charAt(0).toUpperCase() + result.confidence.level.slice(1);
    document.getElementById("heroPhotos").textContent = String(result.aiState.analyzed.length);

    document.getElementById("breakdownList").innerHTML = result.breakdown
      .map(
        ([label, value]) => `
          <div class="breakdown-row">
            <span>${escapeHtml(label)}</span>
            <strong>${currency(value)}</strong>
          </div>
        `
      )
      .join("");

    document.getElementById("warningList").innerHTML = [
      `<div class="warning"><strong>${escapeHtml(result.reviewHeadline)}.</strong> ${escapeHtml(result.reviewMessage)}</div>`,
      ...result.warnings.map((warning) => `<div class="warning">${escapeHtml(warning)}</div>`),
    ].join("");

    document.getElementById("reportSummary").innerHTML = [
      ["Customer", result.inputs.customerName || "Not entered"],
      ["Property", result.inputs.propertyAddress || "Not entered"],
      ["Report date", result.updatedAt.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })],
      ["AI room appendix", result.aiState.analyzed.length > 0 ? "Included" : "Not included yet"],
    ]
      .map(
        ([label, value]) => `
          <div class="summary-row">
            <span>${escapeHtml(label)}</span>
            <strong>${escapeHtml(value)}</strong>
          </div>
        `
      )
      .join("");
  }

  function renderPhotoAreas() {
    elements.photoAreaGrid.innerHTML = photoAreas.map(renderPhotoAreaCard).join("");

    photoAreas.forEach((area) => {
      const fileInput = document.getElementById(`input-${area.id}`);
      const analyzeBtn = document.getElementById(`analyze-${area.id}`);

      fileInput?.setAttribute("accept", ACCEPT_ATTR);
      fileInput?.addEventListener("change", async (event) => {
        const files = Array.from(event.target.files || []);
        await handleAreaFiles(area.id, files);
        event.target.value = "";
      });

      analyzeBtn?.addEventListener("click", () => analyzeArea(area.id));
    });
  }

  function renderPhotoAreaCard(area) {
    const areaState = state.areas[area.id];
    const previews =
      areaState.files.length > 0
        ? areaState.files
            .map(
              (file) => `
                <div class="photo-preview">
                  <img src="${file.dataUrl}" alt="${escapeHtml(area.name)} preview">
                </div>
              `
            )
            .join("")
        : `
          <div class="photo-preview">
            <div class="empty-preview">Add photos here. Mobile camera capture and HEIC files are supported.</div>
          </div>
          <div class="photo-preview">
            <div class="empty-preview">Include clear wide views plus one closer detail shot when possible.</div>
          </div>
        `;

    const componentsMarkup = areaState.analysis
      ? areaState.analysis.components
          .slice(0, 6)
          .map(
            (component) => `
              <div class="summary-row">
                <span>${escapeHtml(component.name)}</span>
                <strong>${currency(component.estimatedValue || 0)}</strong>
              </div>
            `
          )
          .join("")
      : `<div class="hint">Analyze this area to include an itemized estimate in the customer report.</div>`;

    const summary = areaState.analysis
      ? `<div class="room-summary">${escapeHtml(areaState.analysis.roomSummary || "AI analysis completed.")}</div>`
      : "";
    const statusText =
      areaState.status === "loading"
        ? "Analyzing..."
        : areaState.analysis
          ? `Analyzed${areaState.analysis.qualitySignal ? ` - ${areaState.analysis.qualitySignal}` : ""}`
          : area.recommended
            ? "Recommended photo"
            : "Optional photo";
    const errorMarkup = areaState.error ? `<div class="warning">${escapeHtml(areaState.error)}</div>` : "";

    return `
      <div class="photo-card">
        <div>
          <div class="eyebrow">${escapeHtml(statusText)}</div>
          <h3>${escapeHtml(area.name)}</h3>
          <div class="hint">${escapeHtml(area.description)}</div>
        </div>
        <div class="photo-preview-grid">${previews}</div>
        <div class="actions">
          <label class="btn btn-ghost" for="input-${area.id}">Add or take photos</label>
          <input id="input-${area.id}" type="file" accept="${ACCEPT_ATTR}" multiple capture="environment" style="display:none">
          <button id="analyze-${area.id}" class="btn btn-secondary" type="button"${areaState.files.length === 0 ? " disabled" : ""}>Analyze this area</button>
        </div>
        ${summary}
        <div class="summary-list">${componentsMarkup}</div>
        ${errorMarkup}
      </div>
    `;
  }

  async function handleAreaFiles(areaId, files) {
    if (!files.length) {
      return;
    }

    const normalizedFiles = [];
    for (const file of files.slice(0, 4)) {
      normalizedFiles.push(await normalizeImageFile(file));
    }

    state.areas[areaId].files = normalizedFiles;
    state.areas[areaId].analysis = null;
    state.areas[areaId].error = "";
    state.areas[areaId].status = "idle";
    renderPhotoAreas();
    updateEstimate();
  }

  function isHeicLikeFile(file) {
    const type = (file.type || "").toLowerCase();
    const name = (file.name || "").toLowerCase();
    return (
      type.includes("heic") ||
      type.includes("heif") ||
      name.endsWith(".heic") ||
      name.endsWith(".heif") ||
      name.endsWith(".heics") ||
      name.endsWith(".heifs")
    );
  }

  async function normalizeImageFile(file) {
    if (isHeicLikeFile(file) && typeof window.heic2any === "function") {
      const convertedBlob = await window.heic2any({
        blob: file,
        toType: "image/jpeg",
        quality: 0.9,
      });
      const blob = Array.isArray(convertedBlob) ? convertedBlob[0] : convertedBlob;
      const convertedFile = new File([blob], file.name.replace(/\.(heic|heif|heics|heifs)$/i, ".jpg"), {
        type: "image/jpeg",
      });
      return {
        name: convertedFile.name,
        mimeType: convertedFile.type,
        dataUrl: await readFileAsDataUrl(convertedFile),
      };
    }

    return {
      name: file.name,
      mimeType: file.type || "image/jpeg",
      dataUrl: await readFileAsDataUrl(file),
    };
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function getPdfImageFormat(dataUrl) {
    if (dataUrl.startsWith("data:image/png")) {
      return "PNG";
    }
    if (dataUrl.startsWith("data:image/webp")) {
      return "WEBP";
    }
    return "JPEG";
  }

  function fileToPayload(fileRecord) {
    const match = String(fileRecord.dataUrl || "").match(/^data:(.+);base64,(.+)$/);
    return {
      mimeType: match?.[1] || fileRecord.mimeType || "image/jpeg",
      data: match?.[2] || "",
    };
  }

  async function analyzeAllReadyAreas() {
    const readyAreas = photoAreas.filter((area) => state.areas[area.id].files.length > 0);
    for (const area of readyAreas) {
      await analyzeArea(area.id);
    }
  }

  async function analyzeArea(areaId) {
    const areaMeta = photoAreas.find((area) => area.id === areaId);
    const areaState = state.areas[areaId];
    if (!areaMeta || areaState.files.length === 0) {
      return;
    }

    areaState.status = "loading";
    areaState.error = "";
    renderPhotoAreas();

    try {
      const response = await fetch(PHOTO_API_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          roomName: areaMeta.name,
          mode: "home-rebuild",
          images: areaState.files.map(fileToPayload),
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.detail || payload?.error || "AI analysis failed.");
      }

      areaState.analysis = {
        roomSummary: payload.roomSummary || "",
        qualitySignal: payload.qualitySignal || "",
        confidenceNote: payload.confidenceNote || "",
        components: Array.isArray(payload.components) ? payload.components : [],
      };
      areaState.status = "done";
    } catch (error) {
      areaState.error = error?.message || String(error);
      areaState.status = "error";
    }

    renderPhotoAreas();
    updateEstimate();
  }

  function collectReportData() {
    const result = state.latestEstimate || calculateEstimate();
    const dateLabel = result.updatedAt.toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });

    return {
      ...result,
      dateLabel,
      fileName: `home-rebuild-estimate-${(result.inputs.customerName || result.inputs.propertyAddress || "report")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "report"}.pdf`,
    };
  }

  function buildPrintHtml(report) {
    const sections = report.aiState.analyzed
      .map((area) => {
        const images = area.files
          .map((file) => `<img src="${file.dataUrl}" alt="${escapeHtml(area.meta.name)} image">`)
          .join("");
        const items = area.analysis.components
          .map(
            (component) => `
              <div class="line-item">
                <span>${escapeHtml(component.name)}</span>
                <strong>${currency(component.estimatedValue || 0)}</strong>
              </div>
              <div class="item-note">${escapeHtml(component.notes || component.valuationRationale || "")}</div>
            `
          )
          .join("");

        return `
          <section class="sheet room-sheet">
            <div class="room-header">
              <div>
                <div class="kicker">AI Photo Validation</div>
                <h3>${escapeHtml(area.meta.name)}</h3>
              </div>
              <div class="pill">${escapeHtml(area.analysis.qualitySignal || "Analyzed")}</div>
            </div>
            <p class="room-copy">${escapeHtml(area.analysis.roomSummary || "")}</p>
            <div class="image-grid">${images || '<div class="empty">No images attached</div>'}</div>
            <div class="line-list">${items || '<div class="item-note">No itemized observations returned.</div>'}</div>
          </section>
        `;
      })
      .join("");

    const warnings = report.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("");
    const breakdown = report.breakdown
      .map(
        ([label, value]) => `
          <div class="line-item">
            <span>${escapeHtml(label)}</span>
            <strong>${currency(value)}</strong>
          </div>
        `
      )
      .join("");

    return `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <title>Home Rebuild Estimate Report</title>
        <style>
          @page { size: letter; margin: 0.5in; }
          * { box-sizing: border-box; }
          body { margin: 0; font-family: Arial, sans-serif; color: #17313a; background: #ffffff; }
          .sheet {
            width: 100%;
            min-height: 10in;
            padding: 0.55in;
            border: 1px solid #d7d2ca;
            page-break-after: always;
          }
          .sheet:last-child { page-break-after: auto; }
          .banner {
            background: #17313a;
            color: #fffdfa;
            padding: 22px 24px;
            border-radius: 18px;
            margin-bottom: 18px;
          }
          .banner h1 { margin: 10px 0 6px; font-size: 28px; }
          .banner p { margin: 0; color: rgba(255,253,250,0.82); line-height: 1.5; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 18px; }
          .panel {
            border: 1px solid #ddd6cb;
            border-radius: 14px;
            padding: 16px;
            background: #fcf8f1;
          }
          .label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #6a7b81; margin-bottom: 6px; }
          .value { font-size: 16px; font-weight: bold; }
          .amount { font-size: 36px; font-weight: 800; line-height: 1; margin: 8px 0; }
          h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.08em; margin: 18px 0 10px; }
          h3 { margin: 0; font-size: 22px; }
          .line-item {
            display: flex;
            justify-content: space-between;
            gap: 14px;
            padding: 8px 0;
            border-bottom: 1px solid #e4ddd2;
          }
          .line-item:last-child { border-bottom: 0; }
          ul { margin: 0; padding-left: 18px; line-height: 1.6; }
          li { margin-bottom: 8px; }
          .small { color: #54686f; line-height: 1.6; }
          .room-header {
            display: flex;
            justify-content: space-between;
            align-items: start;
            gap: 14px;
            margin-bottom: 12px;
          }
          .kicker { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #a15323; margin-bottom: 6px; }
          .pill {
            display: inline-block;
            padding: 8px 12px;
            border-radius: 999px;
            background: #f0dfce;
            color: #8a461c;
            font-size: 12px;
            font-weight: bold;
          }
          .room-copy { margin: 0 0 14px; color: #54686f; line-height: 1.6; }
          .image-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 10px;
            margin-bottom: 16px;
          }
          .image-grid img, .empty {
            width: 100%;
            aspect-ratio: 4 / 3;
            object-fit: cover;
            border-radius: 14px;
            border: 1px solid #ddd6cb;
            background: #f6f2ec;
          }
          .empty {
            display: grid;
            place-items: center;
            color: #68797f;
            padding: 20px;
          }
          .item-note { font-size: 12px; color: #68797f; line-height: 1.5; margin: 0 0 10px; }
          .two-col {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 14px;
          }
        </style>
      </head>
      <body>
        <section class="sheet">
          <div class="banner">
            <div class="label" style="color: rgba(255,253,250,0.72);">Customer rebuild estimate</div>
            <h1>Home Rebuild Cost Estimate</h1>
            <p>${escapeHtml(report.dateLabel)}${report.inputs.customerName ? ` - Prepared for ${escapeHtml(report.inputs.customerName)}` : ""}</p>
          </div>

          <div class="grid">
            <div class="panel">
              <div class="label">Recommended Coverage A</div>
              <div class="amount">${currency(report.recommendedEstimate)}</div>
              <div class="small">${currency(report.rangeLow)} to ${currency(report.rangeHigh)} suggested rebuild range</div>
            </div>
            <div class="panel">
              <div class="label">Confidence</div>
              <div class="value">${escapeHtml(report.confidence.level.toUpperCase())} - ${report.confidence.score}/100</div>
              <div class="small">${escapeHtml(report.reviewHeadline)}. ${escapeHtml(report.reviewMessage)}</div>
            </div>
          </div>

          <div class="two-col">
            <div class="panel">
              <div class="label">Customer</div>
              <div class="value">${escapeHtml(report.inputs.customerName || "Not entered")}</div>
              <div class="small">${escapeHtml(report.inputs.customerEmail || "")}</div>
            </div>
            <div class="panel">
              <div class="label">Property</div>
              <div class="value">${escapeHtml(report.inputs.propertyAddress || "Not entered")}</div>
              <div class="small">${report.inputs.squareFeet || 0} sq ft - Built ${report.inputs.yearBuilt || "unknown"}</div>
            </div>
          </div>

          <h2>Estimate breakdown</h2>
          <div class="panel">${breakdown}</div>

          <h2>Warnings and follow-up</h2>
          <div class="panel">
            <ul>${warnings || "<li>No major follow-up flags.</li>"}</ul>
          </div>

          <h2>Coverage scope</h2>
          <div class="two-col">
            <div class="panel">
              <div class="value">Usually included</div>
              <div class="small">Dwelling shell, attached garage, roof, siding, windows, drywall, trim, kitchens, baths, flooring, built-ins, and attached porches or decks reflected in the assumptions.</div>
            </div>
            <div class="panel">
              <div class="value">Usually separate review</div>
              <div class="small">Land value, detached structures, contents, ordinance upgrades, unusual site work, specialty outbuildings, and features not visible or disclosed.</div>
            </div>
          </div>
        </section>
        ${sections}
      </body>
      </html>
    `;
  }

  function printEstimate() {
    const report = collectReportData();
    const printWindow = window.open("", "_blank", "width=1200,height=900");
    if (!printWindow) {
      window.alert("Pop-up blocked. Please allow pop-ups to print the styled report.");
      return;
    }

    printWindow.document.open();
    printWindow.document.write(buildPrintHtml(report));
    printWindow.document.close();
    printWindow.focus();
    printWindow.onload = () => {
      printWindow.print();
    };
  }

  async function downloadPdf() {
    const report = collectReportData();
    const jsPdf = window.jspdf?.jsPDF;
    if (!jsPdf) {
      window.alert("PDF library is still loading. Please try again in a moment.");
      return;
    }

    const doc = new jsPdf({ unit: "pt", format: "letter" });
    const pageWidth = 612;
    const pageHeight = 792;
    const margin = 44;
    let y = 100;
    let currentPage = 1;

    const addPageHeader = (subtitle) => {
      doc.setFillColor(20, 48, 58);
      doc.rect(0, 0, pageWidth, 74, "F");
      doc.setTextColor(255, 253, 250);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(22);
      doc.text("Home Rebuild Cost Estimate", margin, 34);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.text(report.dateLabel, margin, 54);
      if (subtitle) {
        doc.text(subtitle, pageWidth - margin, 54, { align: "right" });
      }
      doc.setTextColor(20, 48, 58);
      y = 102;
    };

    const ensureSpace = (neededHeight, subtitle) => {
      if (y + neededHeight <= pageHeight - margin) {
        return;
      }
      doc.addPage();
      currentPage += 1;
      addPageHeader(subtitle);
    };

    const addSectionTitle = (title, subtitle) => {
      ensureSpace(28, subtitle);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text(title.toUpperCase(), margin, y);
      y += 18;
    };

    const addWrappedText = (text, options = {}) => {
      const fontSize = options.fontSize || 10;
      const color = options.color || [84, 104, 111];
      const maxWidth = options.maxWidth || pageWidth - margin * 2;
      const subtitle = options.subtitle || "";
      doc.setFont("helvetica", options.bold ? "bold" : "normal");
      doc.setFontSize(fontSize);
      doc.setTextColor(...color);
      const lines = doc.splitTextToSize(text || "", maxWidth);
      const lineHeight = fontSize * 1.4;
      ensureSpace(lines.length * lineHeight + 4, subtitle);
      doc.text(lines, margin, y);
      y += lines.length * lineHeight + 4;
      doc.setTextColor(20, 48, 58);
    };

    const addRow = (label, value, subtitle) => {
      ensureSpace(18, subtitle);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.text(label, margin, y);
      doc.setFont("helvetica", "bold");
      doc.text(value, pageWidth - margin, y, { align: "right" });
      y += 18;
    };

    addPageHeader("Summary");
    addSectionTitle("Coverage summary", "Summary");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(30);
    doc.text(currency(report.recommendedEstimate), margin, y + 8);
    y += 34;
    addWrappedText(`${currency(report.rangeLow)} to ${currency(report.rangeHigh)} suggested rebuild range`, {
      fontSize: 10,
      color: [84, 104, 111],
      subtitle: "Summary",
    });
    addWrappedText(report.reviewHeadline + ". " + report.reviewMessage, {
      subtitle: "Summary",
    });

    addSectionTitle("Property and customer", "Summary");
    addRow("Customer", report.inputs.customerName || "Not entered", "Summary");
    addRow("Email", report.inputs.customerEmail || "Not entered", "Summary");
    addRow("Property", report.inputs.propertyAddress || "Not entered", "Summary");
    addRow("Sq ft / built", `${report.inputs.squareFeet || 0} sq ft - ${report.inputs.yearBuilt || "unknown"}`, "Summary");
    addRow("Confidence", `${report.confidence.level.toUpperCase()} - ${report.confidence.score}/100`, "Summary");
    addRow("AI appendix", report.aiState.analyzed.length > 0 ? "Included" : "Not included", "Summary");

    addSectionTitle("Estimate breakdown", "Summary");
    report.breakdown.forEach(([label, value]) => addRow(label, currency(value), "Summary"));

    addSectionTitle("Warnings and follow-up", "Summary");
    if (report.warnings.length === 0) {
      addWrappedText("No major follow-up warnings were generated.", { subtitle: "Summary" });
    } else {
      report.warnings.forEach((warning) => addWrappedText(`- ${warning}`, { subtitle: "Summary" }));
    }

    addSectionTitle("Coverage scope", "Summary");
    addWrappedText("Usually included: dwelling shell, attached garage, roof, siding, windows, drywall, trim, kitchens, baths, flooring, built-ins, and attached porches or decks reflected in the assumptions.", { subtitle: "Summary" });
    addWrappedText("Usually separate review: land value, detached structures, contents, ordinance upgrades, unusual site work, specialty outbuildings, and features not visible or disclosed.", { subtitle: "Summary" });

    for (const area of report.aiState.analyzed) {
      ensureSpace(40, area.meta.name);
      doc.addPage();
      currentPage += 1;
      addPageHeader(area.meta.name);
      addSectionTitle(area.meta.name, area.meta.name);
      addWrappedText(area.analysis.roomSummary || "AI analysis completed.", { subtitle: area.meta.name });
      if (area.analysis.qualitySignal) {
        addRow("AI quality signal", area.analysis.qualitySignal, area.meta.name);
      }
      if (area.analysis.confidenceNote) {
        addWrappedText(area.analysis.confidenceNote, { subtitle: area.meta.name });
      }

      const imageWidth = 244;
      const imageHeight = 180;
      let column = 0;
      for (const file of area.files) {
        ensureSpace(imageHeight + 18, area.meta.name);
        const x = margin + column * (imageWidth + 12);
        doc.addImage(file.dataUrl, getPdfImageFormat(file.dataUrl), x, y, imageWidth, imageHeight);
        column += 1;
        if (column === 2) {
          column = 0;
          y += imageHeight + 16;
        }
      }
      if (column !== 0) {
        y += imageHeight + 16;
      }

      addSectionTitle("Itemized observations", area.meta.name);
      if (area.analysis.components.length === 0) {
        addWrappedText("No itemized observations returned for this area.", { subtitle: area.meta.name });
      } else {
        area.analysis.components.forEach((component) => {
          addRow(component.name, currency(component.estimatedValue || 0), area.meta.name);
          if (component.notes || component.valuationRationale) {
            addWrappedText(component.notes || component.valuationRationale, {
              fontSize: 9,
              color: [84, 104, 111],
              subtitle: area.meta.name,
            });
          }
        });
      }
    }

    doc.save(report.fileName);
  }
})();


