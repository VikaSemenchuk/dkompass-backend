/*
  Plan für die IDs in den ursprünglichen JSON-Dateien:

  ready/l1_user_situations.json
    { "id": "situation.umzug-wohnen", "name": "Umzug & Wohnen", ... }

  ready/l2_umzug_wohnen.json
    { "id": "category.meldung-wohnsitz",
      "parentId": "situation.umzug-wohnen", ... }

  ready/l3_umzug_wohnen_services.json
    { "id": "service.wohnsitz-anmelden",
      "parentId": "category.meldung-wohnsitz",
      "previousStep": null, ... }

  previousStep kann eine Zeichenkette, null oder ein Array von Zeichenketten sein.
  Der Wert verweist auf die ID der vorherigen Dienstleistung und erzeugt eine
  gerichtete Verbindung previous -> current. Die aktuellen Platzhalter {{...}}
  werden nur vorübergehend als Fallback unterstützt.
*/

const FILES = {
  situations: "../ready/l1_user_situations.json",
  categories: [
    "../ready/l2_umzug_wohnen.json",
    "../ready/l2_migration_integration.json",
    "../ready/l2_mobilitat_fahrzeug.json",
    "../ready/l2_partnerschaft_familie.json",
    "../ready/l2_arbeit.json",
  ],
  services: [
    "../ready/l3_umzug_wohnen_services.json",
    "../ready/l3_migration_integration_services.json",
    "../ready/l3_mobilitat_fahrzeug_services.json",
    "../ready/l3_partnerschaft_familie_services.json",
    "../ready/l3_arbeit_services.json",
  ],
};

const $ = (selector) => document.querySelector(selector);
let cy = null;

function textFromHtml(value) {
  if (!value) return "";
  const doc = new DOMParser().parseFromString(String(value), "text/html");
  return (doc.body.textContent || "").replace(/\s+/g, " ").trim();
}

function shorten(value, limit = 250) {
  const text = textFromHtml(value);
  return text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text;
}

function slug(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function asList(value) {
  if (value == null || value === "") return [];
  return Array.isArray(value) ? value : [value];
}

function escapeHtml(value) {
  return String(value || "").replace(
    /[&<>'"]/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "'": "&#39;",
        '"': "&quot;",
      })[character],
  );
}

function htmlOrEmpty(value) {
  return value
    ? String(value)
    : '<span class="service-panel__empty">Keine Daten verfügbar</span>';
}

function renderAdditionalInformation(items) {
  if (!Array.isArray(items) || !items.length) return "";
  return `<dl class="service-details service-details--nested">${items.map((item) => `<div class="service-details__item"><dt>${escapeHtml(item.textKey || "Zusätzliche Informationen")}</dt><dd>${escapeHtml(item.textValue || "")}</dd></div>`).join("")}</dl>`;
}

function renderDetailValue(detail) {
  const content = detail.text || "";
  const nested =
    Array.isArray(detail.details) && detail.details.length
      ? renderDetails(detail.details, true)
      : "";
  const additional = renderAdditionalInformation(detail.additionalInformation);
  return (
    `${content ? htmlOrEmpty(content) : ""}${nested}${additional}` ||
    '<span class="service-panel__empty">Keine Daten verfügbar</span>'
  );
}

function renderDetails(details, nested = false) {
  if (!Array.isArray(details) || !details.length) return "";
  const visibleDetails = details.filter(
    (detail) => detail && detail.filled !== false,
  );
  if (!visibleDetails.length) return "";
  return `<dl class="service-details${nested ? " service-details--nested" : ""}">${visibleDetails.map((detail) => `<div class="service-details__item"><dt>${escapeHtml(detail.title || detail.xZufiCategory || "Detail")}</dt><dd>${renderDetailValue(detail)}</dd></div>`).join("")}</dl>`;
}

function openServicePanel(service) {
  $("#service-panel-title").textContent = service.name || "Dienstleistung";
  const detailsMarkup = renderDetails(service.details);
  $("#service-panel-body").innerHTML = `
    ${renderOnlineActions(service)}
    <section class="service-panel__section">
      <h3 class="service-panel__section-title">Teaser</h3>
      <div class="service-panel__content">${htmlOrEmpty(service.teaser)}</div>
    </section>
    <section class="service-panel__section">
      <h3 class="service-panel__section-title">Beschreibung</h3>
      <div class="service-panel__content">${htmlOrEmpty(service.description)}</div>
    </section>
    ${
      detailsMarkup
        ? `<section class="service-panel__section">
      <h3 class="service-panel__section-title">Details</h3>
      ${detailsMarkup}
    </section>`
        : ""
    }`;
  $("#service-panel").classList.add("is-open");
  $("#service-panel").setAttribute("aria-hidden", "false");
}

function closeServicePanel() {
  $("#service-panel").classList.remove("is-open");
  $("#service-panel").setAttribute("aria-hidden", "true");
}

function renderOnlineActions(service) {
  const links = (service.onlineServiceLinks || []).filter((link) =>
    /^https?:\/\//i.test(link.uri || ""),
  );
  const status = $("#service-panel-online-status");
  status.hidden = links.length === 0;
  if (!links.length) return "";
  return `<section class="service-panel__online-actions">
    <h3 class="service-panel__online-actions-title">Online-Dienst starten</h3>
    ${links.map((link) => `<a class="service-panel__online-button" href="${escapeHtml(link.uri)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.title || "Online-Dienst öffnen")}</a>`).join("")}
  </section>`;
}

function makePresetPositions(graph) {
  const positions = {};
  const nodeGap = 45;
  const serviceWidth = 270;
  const serviceHeight = 120;
  const columnWidth = serviceWidth + nodeGap;
  const serviceRowHeight = serviceHeight + nodeGap;
  const situations = graph.nodes.filter(
    (node) => node.data.type === "situation",
  );
  const categories = graph.nodes.filter(
    (node) => node.data.type === "category",
  );
  const services = graph.nodes.filter((node) => node.data.type === "service");
  const categoryServices = new Map(
    categories.map((category) => [
      category.data.id.replace("category:", ""),
      [],
    ]),
  );
  const situationBounds = new Map();

  const categoryGap = 110;
  const groupWidths = categories.map((category) => {
    const count = services.filter(
      (service) =>
        service.data.categoryId === category.data.id.replace("category:", ""),
    ).length;
    const columns = count > 6 ? 3 : 2;
    return { category, columns, width: columns * columnWidth + categoryGap };
  });
  const totalWidth = groupWidths.reduce((sum, group) => sum + group.width, 0);
  let cursor = Math.max(450, (situations.length * 340 - totalWidth) / 2);

  groupWidths.forEach(({ category, columns, width }) => {
    const categoryId = category.data.id.replace("category:", "");
    const categoryX = cursor + width / 2;
    positions[category.data.id] = { x: categoryX, y: 330 };
    if (category.data.situationId) {
      const situationNodeId = `situation:${category.data.situationId}`;
      const bounds = situationBounds.get(situationNodeId) || {
        left: cursor,
        right: cursor + width,
      };
      bounds.left = Math.min(bounds.left, cursor);
      bounds.right = Math.max(bounds.right, cursor + width);
      situationBounds.set(situationNodeId, bounds);
    }
    categoryServices.set(
      categoryId,
      services.filter((service) => service.data.categoryId === categoryId),
    );
    cursor += width;

    const group = categoryServices.get(categoryId);
    const successors = new Map(group.map((service) => [service.data.id, []]));

    group.forEach((child) => {
      asList(child.data.previousStep).forEach((previous) => {
        group.forEach((parent) => {
          if (parent.data.serviceId === previous)
            successors.get(parent.data.id).push(child);
        });
      });
    });

    const placed = new Set();
    const chainColumns = new Set();
    let nextChainColumn = 0;

    // Linear chains occupy one column from top to bottom.
    group.forEach((start) => {
      const startId = start.data.id;
      if (asList(start.data.previousStep).some(Boolean) || placed.has(startId))
        return;
      const chain = [start];
      let currentId = startId;
      while (successors.get(currentId)?.length === 1) {
        const next = successors.get(currentId)[0];
        const nextId = next.data.id;
        const current = chain[chain.length - 1];
        if (
          !asList(next.data.previousStep).includes(current.data.serviceId) ||
          chain.some((item) => item.data.id === nextId)
        )
          break;
        chain.push(next);
        currentId = nextId;
      }
      if (chain.length < 2) return;
      const column = nextChainColumn % columns;
      nextChainColumn += 1;
      chainColumns.add(column);
      chain.forEach((service, row) => {
        positions[service.data.id] = {
          x:
            categoryX -
            ((columns - 1) * columnWidth) / 2 +
            column * columnWidth,
          y: 520 + row * serviceRowHeight,
        };
        placed.add(service.data.id.replace("service:", ""));
      });
    });

    const freeColumns = Array.from(
      { length: columns },
      (_, index) => index,
    ).filter((index) => !chainColumns.has(index));
    const columnsToUse = freeColumns.length
      ? freeColumns
      : Array.from({ length: columns }, (_, index) => index);
    let remainderIndex = 0;
    group.forEach((service) => {
      const serviceId = service.data.id.replace("service:", "");
      if (placed.has(serviceId)) return;
      const column = columnsToUse[remainderIndex % columnsToUse.length];
      const row = Math.floor(remainderIndex / columnsToUse.length);
      positions[service.data.id] = {
        x: categoryX - ((columns - 1) * columnWidth) / 2 + column * columnWidth,
        y: 520 + row * serviceRowHeight,
      };
      remainderIndex += 1;
    });
  });

  // Place every situation above the center of the complete category range
  // that belongs to it, rather than using fixed positions.
  situations.forEach((situation, index) => {
    const bounds = situationBounds.get(situation.data.id);
    positions[situation.data.id] = bounds
      ? { x: (bounds.left + bounds.right) / 2, y: 100 }
      : { x: 300 + index * 355, y: 100 };
  });

  // Keep any unexpected or disconnected node visible.
  graph.nodes.forEach((node, index) => {
    if (!positions[node.data.id])
      positions[node.data.id] = { x: 300 + index * 300, y: 100 };
  });
  return positions;
}

function makeGraphData(situations, categories, services) {
  const target =
    situations.find((item) => item.name === "Umzug & Wohnen") || situations[0];
  const situationIds = new Map();
  const targetId = target.id || `situation.${slug(target.name)}`;
  const categoryId = new Map();
  const categoryByPlaceholder = new Map();
  const serviceNodesById = new Map();
  const serviceNodeIds = new Map();
  const nodes = [];
  const edges = [];
  const unresolved = [];

  // Alle L1-Situationen werden oben angezeigt. Kategorien aus der aktuellen
  // Datei werden über category.parentId mit ihrer Situation verbunden.
  situations.forEach((situation, index) => {
    const id = situation.id || `situation.${slug(situation.name) || index + 1}`;
    situationIds.set(id, id);
    situationIds.set(situation.name, id);
    nodes.push({
      data: {
        id: `situation:${id}`,
        type: "situation",
        name: situation.name,
        description: shorten(situation.description),
        label: `${situation.name}\n\n${shorten(situation.description)}`,
      },
    });
  });

  categories.forEach((category, index) => {
    const id = category.id || `category.${slug(category.name) || index + 1}`;
    categoryId.set(category.name, id);
    categoryByPlaceholder.set(
      `{{L2_ID_${slug(category.name).toUpperCase().replace(/-/g, "_")}}}`,
      id,
    );

    // Current source uses a longer legacy placeholder for this category.
    if (category.name === "Haushalt & Weitere") {
      categoryByPlaceholder.set("{{L2_ID_HAUSHALT_ABFALL_WEITERE}}", id);
    }

    const parentSituationId =
      situationIds.get(category.parentId) ||
      (category.parentId === "{{L1_ID}}" ? targetId : null);
    nodes.push({
      data: {
        id: `category:${id}`,
        type: "category",
        situationId: parentSituationId,
        name: category.name,
        description: shorten(category.description),
        label: `${category.name}\n\n${shorten(category.description)}`,
      },
    });
    if (parentSituationId) {
      edges.push({
        data: {
          id: `edge:${parentSituationId}->${id}`,
          source: `situation:${parentSituationId}`,
          target: `category:${id}`,
          type: "hierarchy",
        },
      });
    } else {
      unresolved.push(
        `Kategorie „${category.name}“: parentId „${category.parentId || "leer"}“`,
      );
    }
  });

  services.forEach((service, index) => {
    const serviceId =
      service.id || `service.${slug(service.name) || index + 1}`;
    const parentId = categoryIdFromReference(
      service.parentId,
      categoryId,
      categoryByPlaceholder,
    );
    const nodeId = `service:${serviceId}:${parentId || "unassigned"}:${index}`;
    const node = {
      data: {
        id: nodeId,
        type: "service",
        serviceId,
        name: service.name,
        description: shorten(service.teaser || service.description),
        label: `${service.name}\n\n${shorten(service.teaser || service.description)}`,
        categoryId: parentId,
        previousStep: service.previousStep,
        service,
      },
    };
    nodes.push(node);
    if (!serviceNodesById.has(serviceId)) serviceNodesById.set(serviceId, []);
    serviceNodesById.get(serviceId).push(node);
    serviceNodeIds.set(service, nodeId);

    const hasPreviousStep = asList(service.previousStep).some(Boolean);
    if (parentId && !hasPreviousStep) {
      edges.push({
        data: {
          id: `edge:${parentId}->${nodeId}`,
          source: `category:${parentId}`,
          target: nodeId,
          type: "hierarchy",
        },
      });
    } else {
      if (!parentId)
        unresolved.push(
          `Dienstleistung „${service.name}“: parentId „${service.parentId || "leer"}“`,
        );
    }
  });

  services.forEach((service) => {
    const currentId = serviceNodeIds.get(service);
    const currentNode = nodes.find((node) => node.data.id === currentId);
    asList(service.previousStep).forEach((previous) => {
      if (!previous || previous === currentNode.data.serviceId) return;
      if (previous.includes("{{")) {
        unresolved.push(
          `Dienstleistung „${service.name}“: previousStep „${previous}“`,
        );
        return;
      }
      const previousNodes = serviceNodesById.get(previous);
      if (!previousNodes?.length) {
        unresolved.push(
          `Dienstleistung „${service.name}“: vorherige Dienstleistung „${previous}“ nicht gefunden`,
        );
        return;
      }
      const sameCategory = previousNodes.filter(
        (node) => node.data.categoryId === currentNode.data.categoryId,
      );
      const sources = sameCategory.length ? sameCategory : previousNodes;
      sources.forEach((source) => {
        edges.push({
          data: {
            id: `edge:${source.data.id}->${currentId}`,
            source: source.data.id,
            target: currentId,
            type: "previous",
          },
        });
      });
    });
  });

  return { nodes, edges, unresolved };
}

function categoryIdFromReference(reference, categoryId, categoryByPlaceholder) {
  if (!reference) return null;
  if (categoryByPlaceholder.has(reference))
    return categoryByPlaceholder.get(reference);
  for (const [name, id] of categoryId)
    if (id === reference || name === reference) return id;
  return null;
}

function render(graph) {
  if (cy) cy.destroy();
  cy = cytoscape({
    container: $("#cy"),
    elements: [...graph.nodes, ...graph.edges],
    style: [
      {
        selector: "node",
        style: {
          shape: "roundrectangle",
          label: "data(label)",
          "text-wrap": "wrap",
          "text-max-width": 235,
          "font-size": 12,
          "font-weight": 400,
          color: "#172033",
          "text-valign": "center",
          "text-halign": "left-inside",
          "text-justification": "left",
          width: 270,
          height: 120,
          padding: 12,
          "border-width": 2,
          "border-color": "#cbd5e1",
          "background-color": "#ffffff",
        },
      },
      {
        selector: 'node[type="situation"]',
        style: {
          "background-color": "#dbeafe",
          "border-color": "#2563eb",
          "font-size": 14,
          width: 310,
          height: 125,
        },
      },
      {
        selector: 'node[type="category"]',
        style: {
          "background-color": "#ccfbf1",
          "border-color": "#0f766e",
          width: 290,
          height: 125,
        },
      },
      {
        selector: 'node[type="service"]',
        style: {
          "background-color": "#ede9fe",
          "border-color": "#7c3aed",
          height: 120,
        },
      },
      {
        selector: "edge",
        style: {
          "curve-style": "taxi",
          "taxi-direction": "downward",
          "taxi-turn": "50%",
          "taxi-turn-min-distance": 18,
          width: 1.5,
          "line-color": "#94a3b8",
          "target-arrow-shape": "triangle",
          "target-arrow-color": "#94a3b8",
        },
      },
      {
        selector: 'edge[type="previous"]',
        style: {
          "curve-style": "taxi",
          "taxi-direction": "downward",
          "taxi-turn": "50%",
          "taxi-turn-min-distance": 18,
          "line-color": "#f59e0b",
          "target-arrow-color": "#f59e0b",
          "line-style": "dashed",
          width: 2,
        },
      },
      {
        selector: ":selected",
        style: { "overlay-color": "#2563eb", "overlay-opacity": 0.12 },
      },
    ],
    layout: {
      name: "preset",
      positions: makePresetPositions({
        nodes: [...graph.nodes],
        edges: [...graph.edges],
      }),
      fit: true,
      padding: 55,
      animate: false,
    },
  });
  cy.on("tap", 'node[type="service"]', (event) =>
    openServicePanel(event.target.data("service")),
  );
  $("#fit").onclick = () => cy.fit(undefined, 35);
}

async function load() {
  closeServicePanel();
  $("#status").textContent = "JSON-Dateien werden geladen …";
  $("#status").style.color = "#526078";
  try {
    const situationResponse = await fetch(FILES.situations);
    const categoryResponses = await Promise.all(
      FILES.categories.map((file) => fetch(file)),
    );
    const serviceResponses = await Promise.all(
      FILES.services.map((file) => fetch(file)),
    );
    const responses = [
      situationResponse,
      ...categoryResponses,
      ...serviceResponses,
    ];
    if (responses.some((response) => !response.ok))
      throw new Error(
        "Eine oder mehrere JSON-Dateien konnten nicht geladen werden.",
      );
    const situations = await situationResponse.json();
    const categories = (
      await Promise.all(categoryResponses.map((response) => response.json()))
    ).flat();
    const services = (
      await Promise.all(serviceResponses.map((response) => response.json()))
    ).flat();
    const graph = makeGraphData(situations, categories, services);
    render(graph);
    $("#status").textContent =
      `${graph.nodes.length} Knoten · ${graph.edges.length} Verbindungen`;
    if (graph.unresolved.length) {
      $("#status").textContent +=
        ` · nicht aufgelöste Verbindungen: ${graph.unresolved.length}`;
    }
  } catch (error) {
    $("#status").textContent = "Fehler beim Laden";
    $("#status").style.color = "#8d1c1c";
  }
}

$("#reload").onclick = load;
$("#service-panel-close").onclick = closeServicePanel;
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeServicePanel();
});
load();
