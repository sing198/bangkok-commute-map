import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  ChevronDown,
  ChevronUp,
  CircleDot,
  Filter,
  Layers,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  Minus,
  Plus,
  RotateCcw,
  Tag,
  X,
} from 'lucide-react';
import {
  OPERATOR_LABEL,
  type ListingResult,
  type NetworkEdge,
  type OfficePoint,
  type ReachableStation,
  type Station,
  type ZoneColor,
} from '../types/commute';
import {
  getListingDisplayTitle,
  getStationDisplayName,
  pickText,
  useI18n,
} from '../utils/i18n';
import {
  clusterListingsByGrid,
  formatCompactBaht,
  formatListingPricePill,
  selectVisiblePricePills,
  shouldClusterListings,
  type MapViewportBounds,
} from '../utils/mapClustering';
import { formatRentSnapshotDate, getListingRentRange } from '../utils/rentPricing';
import {
  TRANSIT_LINES,
  getLineMeta,
  getStationShortCode,
  normalizeLineKey,
  resolveRouteSegmentLineKey,
  type TransitLineKey,
} from '../utils/transitLines';
const TransitLineInfoCard = lazy(() =>
  import('./TransitLineInfoCard').then((m) => ({ default: m.TransitLineInfoCard }))
);
const SelectedListingMapCard = lazy(() =>
  import('./SelectedListingMapCard').then((m) => ({ default: m.SelectedListingMapCard }))
);

interface CommuteMapProps {
  office: OfficePoint;
  officeB: OfficePoint | null;
  activeOfficeSlot: 'A' | 'B';
  onMoveOffice: (next: OfficePoint) => void;
  onMoveOfficeB: (next: OfficePoint) => void;
  onLocateUser: (next: OfficePoint) => void;
  onSelectStation: (station: Station) => void;
  allStations: Station[];
  networkEdges: NetworkEdge[];
  highlightedLines: TransitLineKey[];
  inspectedLine: TransitLineKey | null;
  lineFitTick: number;
  onToggleHighlightLine: (lineKey: TransitLineKey) => void;
  onInspectLine: (lineKey: TransitLineKey) => void;
  onCloseInspectedLine: () => void;
  onClearHighlightedLines: () => void;
  filterByHighlightedLines: boolean;
  onToggleFilterByHighlightedLines: () => void;
  selectedStationId: string | null;
  reachableStations: ReachableStation[];
  listings: ListingResult[];
  selectedListingId: string | null;
  onSelectListing: (listing: ListingResult) => void;
  onClearSelectedListing: () => void;
  compareIds: string[];
  onToggleCompare: (id: string) => void;
  savedIds: Set<string>;
  onToggleSave: (listing: ListingResult) => void;
  loading: boolean;
  totalListingsCount: number;
  walkMaxM: number;
  focusTarget: { lat: number; lng: number; tick: number } | null;
}

type MapStyleKey = 'street' | 'minimal' | 'satellite';
type MapPinMode = 'price' | 'time';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function shortPoiLabel(name: string, maxLen = 14): string {
  return name.length > maxLen ? `${name.slice(0, maxLen - 1)}…` : name;
}

const MAP_STYLE_OPTIONS: Array<{
  key: MapStyleKey;
  labelTH: string;
  labelEN: string;
  descTH: string;
  descEN: string;
}> = [
  { key: 'street', labelTH: 'แผนที่', labelEN: 'Street', descTH: 'ถนน + ชื่อซอยไทย', descEN: 'OpenStreetMap streets' },
  { key: 'minimal', labelTH: 'มินิมอล', labelEN: 'Minimal', descTH: 'พื้นเทาอ่อน เน้นสายรถไฟฟ้า', descEN: 'Light canvas for rail lines' },
  { key: 'satellite', labelTH: 'ดาวเทียม', labelEN: 'Satellite', descTH: 'ภาพถ่ายดาวเทียม + ถนน', descEN: 'Satellite imagery + roads' },
];

const ZONE_HEX: Record<ZoneColor, string> = {
  green: '#10b981',
  yellow: '#f59e0b',
  orange: '#f97316',
  red: '#ef4444',
};

export function CommuteMap({
  office,
  officeB,
  activeOfficeSlot,
  onMoveOffice,
  onMoveOfficeB,
  onLocateUser,
  onSelectStation,
  allStations,
  networkEdges,
  highlightedLines,
  inspectedLine,
  lineFitTick,
  onToggleHighlightLine,
  onInspectLine,
  onCloseInspectedLine,
  onClearHighlightedLines,
  filterByHighlightedLines,
  onToggleFilterByHighlightedLines,
  selectedStationId,
  reachableStations,
  listings,
  selectedListingId,
  onSelectListing,
  onClearSelectedListing,
  compareIds,
  onToggleCompare,
  savedIds,
  onToggleSave,
  loading,
  totalListingsCount,
  walkMaxM,
  focusTarget,
}: CommuteMapProps) {
  const { lang, t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const canvasRendererRef = useRef<L.Canvas | null>(null);
  const officeMarkerRef = useRef<L.Marker | null>(null);
  const officeBMarkerRef = useRef<L.Marker | null>(null);
  const zonesLayerRef = useRef<L.LayerGroup | null>(null);
  const linesLayerRef = useRef<L.LayerGroup | null>(null);
  const selectedContextLayerRef = useRef<L.LayerGroup | null>(null);
  const listingsLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const userLocationLayerRef = useRef<L.LayerGroup | null>(null);
  const linePinLayerRef = useRef<L.LayerGroup | null>(null);
  const onMoveOfficeRef = useRef(onMoveOffice);
  const onMoveOfficeBRef = useRef(onMoveOfficeB);
  const activeOfficeSlotRef = useRef(activeOfficeSlot);
  const officeBRef = useRef(officeB);
  const onSelectStationRef = useRef(onSelectStation);
  const onInspectLineRef = useRef(onInspectLine);
  const skipNextPanRef = useRef(false);
  const prevHasOfficeBRef = useRef(Boolean(officeB));
  const [barExpanded, setBarExpanded] = useState(true);
  const [mapStyle, setMapStyle] = useState<MapStyleKey>('street');
  const [pinMode, setPinMode] = useState<MapPinMode>('price');
  const [showWalkContext, setShowWalkContext] = useState(true);
  const [mapViewport, setMapViewport] = useState<{
    zoom: number;
    bounds: MapViewportBounds | null;
  }>({ zoom: 12, bounds: null });
  const [styleMenuOpen, setStyleMenuOpen] = useState(false);
  const [clickedLinePin, setClickedLinePin] = useState<{
    lineKey: TransitLineKey;
    lat: number;
    lng: number;
  } | null>(null);
  const [locating, setLocating] = useState(false);
  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lng: number;
    accuracy: number;
  } | null>(null);
  const [geoMessage, setGeoMessage] = useState<{
    tone: 'error' | 'info';
    text: string;
  } | null>(null);

  onMoveOfficeRef.current = onMoveOffice;
  onMoveOfficeBRef.current = onMoveOfficeB;
  activeOfficeSlotRef.current = activeOfficeSlot;
  officeBRef.current = officeB;
  onSelectStationRef.current = onSelectStation;
  onInspectLineRef.current = onInspectLine;

  const stationsById = useMemo(() => {
    const map = new Map<string, Station>();
    for (const st of allStations) {
      map.set(st.id, st);
    }
    for (const rs of reachableStations) {
      if (!map.has(rs.station.id)) {
        map.set(rs.station.id, rs.station);
      }
    }
    return map;
  }, [allStations, reachableStations]);

  const reachableById = useMemo(() => {
    const map = new Map<string, ReachableStation>();
    for (const rs of reachableStations) {
      map.set(rs.station.id, rs);
    }
    return map;
  }, [reachableStations]);

  const highlightedSet = useMemo(() => new Set<TransitLineKey>(highlightedLines), [highlightedLines]);

  // Initialize Leaflet map once with high-performance Canvas renderer for 2,000+ markers
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const canvasRenderer = L.canvas({ padding: 0.5 });
    canvasRendererRef.current = canvasRenderer;

    const map = L.map(containerRef.current, {
      center: [office.lat, office.lng],
      zoom: 12,
      zoomControl: false,
      preferCanvas: true,
    });

    // Base tile layer group (managed by mapStyle effect — 100% free, zero API key)
    baseLayerGroupRef.current = L.layerGroup().addTo(map);

    // Layer order: travel zones (bottom) -> rail lines -> walk ring/POIs -> active route -> listing pins -> user GPS dot
    zonesLayerRef.current = L.layerGroup().addTo(map);
    linesLayerRef.current = L.layerGroup().addTo(map);
    selectedContextLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    listingsLayerRef.current = L.layerGroup().addTo(map);
    userLocationLayerRef.current = L.layerGroup().addTo(map);
    linePinLayerRef.current = L.layerGroup().addTo(map);

    const syncViewport = () => {
      const b = map.getBounds();
      setMapViewport({
        zoom: map.getZoom(),
        bounds: {
          south: b.getSouth(),
          north: b.getNorth(),
          west: b.getWest(),
          east: b.getEast(),
        },
      });
    };
    map.on('moveend zoomend', syncViewport);
    syncViewport();

    const officeIcon = L.divIcon({
      className: '',
      html: `<div class="office-pin-pulse" title="ลากเพื่อย้ายจุดออฟฟิศ">งาน</div>`,
      iconSize: [44, 44],
      iconAnchor: [22, 22],
    });

    const marker = L.marker([office.lat, office.lng], {
      icon: officeIcon,
      draggable: true,
      zIndexOffset: 1000,
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      onMoveOfficeRef.current({ lat: pos.lat, lng: pos.lng });
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      setStyleMenuOpen(false);
      if (officeBRef.current && activeOfficeSlotRef.current === 'B') {
        onMoveOfficeBRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
      } else {
        onMoveOfficeRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
      }
    });

    officeMarkerRef.current = marker;
    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      if (officeBMarkerRef.current) {
        officeBMarkerRef.current.remove();
        officeBMarkerRef.current = null;
      }
      map.remove();
      mapRef.current = null;
      baseLayerGroupRef.current = null;
      canvasRendererRef.current = null;
    };
  }, []);

  // Swap free, keyless basemap layers cleanly when user switches style
  useEffect(() => {
    const group = baseLayerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (mapStyle === 'street') {
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxNativeZoom: 19,
        maxZoom: 19,
        zIndex: 1,
        className: 'bkk-osm-clean',
      }).addTo(group);
    } else if (mapStyle === 'minimal') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Tiles &copy; Esri',
          maxNativeZoom: 16,
          maxZoom: 19,
          zIndex: 1,
        }
      ).addTo(group);
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: '',
          maxNativeZoom: 16,
          maxZoom: 19,
          zIndex: 2,
          opacity: 0.9,
        }
      ).addTo(group);
    } else {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Imagery &copy; Esri',
          maxNativeZoom: 18,
          maxZoom: 19,
          zIndex: 1,
        }
      ).addTo(group);
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: '',
          maxNativeZoom: 18,
          maxZoom: 19,
          zIndex: 2,
          opacity: 0.85,
        }
      ).addTo(group);
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: '',
          maxNativeZoom: 18,
          maxZoom: 19,
          zIndex: 3,
          opacity: 0.95,
        }
      ).addTo(group);
    }
  }, [mapStyle]);

  // Update office A marker & pan smoothly when office changes
  useEffect(() => {
    if (!mapRef.current || !officeMarkerRef.current) return;
    officeMarkerRef.current.setLatLng([office.lat, office.lng]);
    if (skipNextPanRef.current) {
      skipNextPanRef.current = false;
      return;
    }
    if (!officeB) {
      mapRef.current.panTo([office.lat, office.lng], { animate: true, duration: 0.4 });
    }
  }, [office.lat, office.lng, officeB]);

  // Update Office A label ("งาน" vs "งาน A") and render draggable Office B marker in Dual Mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !officeMarkerRef.current) return;

    const isDual = Boolean(officeB);
    const labelA = lang === 'en' ? (isDual ? 'Work A' : 'Work') : isDual ? 'งาน A' : 'งาน';
    const labelB = lang === 'en' ? 'Work B' : 'งาน B';
    officeMarkerRef.current.setIcon(
      L.divIcon({
        className: '',
        html: `<div class="office-pin-pulse" title="${lang === 'en' ? 'Drag to move office pin' : 'ลากเพื่อย้ายจุดออฟฟิศ'}">${labelA}</div>`,
        iconSize: [44, 44],
        iconAnchor: [22, 22],
      })
    );
    officeMarkerRef.current.setZIndexOffset(isDual && activeOfficeSlot === 'B' ? 990 : 1020);

    if (officeB) {
      const iconB = L.divIcon({
        className: '',
        html: `<div class="office-b-pin-pulse" title="${lang === 'en' ? 'Drag to move Office B' : 'ลากเพื่อย้ายจุดออฟฟิศ B'}">${labelB}</div>`,
        iconSize: [44, 44],
        iconAnchor: [22, 22],
      });
      if (!officeBMarkerRef.current) {
        const markerB = L.marker([officeB.lat, officeB.lng], {
          icon: iconB,
          draggable: true,
          zIndexOffset: activeOfficeSlot === 'B' ? 1020 : 990,
        }).addTo(map);
        markerB.on('dragend', () => {
          const pos = markerB.getLatLng();
          onMoveOfficeBRef.current({ lat: pos.lat, lng: pos.lng });
        });
        officeBMarkerRef.current = markerB;
      } else {
        officeBMarkerRef.current.setLatLng([officeB.lat, officeB.lng]);
        officeBMarkerRef.current.setIcon(iconB);
        officeBMarkerRef.current.setZIndexOffset(activeOfficeSlot === 'B' ? 1020 : 990);
      }

      // When dual mode is freshly turned on, fit both A & B cleanly in view
      if (!prevHasOfficeBRef.current) {
        const bounds = L.latLngBounds([
          [office.lat, office.lng],
          [officeB.lat, officeB.lng],
        ]);
        map.fitBounds(bounds.pad(0.35), {
          paddingTopLeft: [48, 108],
          paddingBottomRight: [48, 56],
          maxZoom: 13,
          animate: true,
          duration: 0.5,
        });
      }
    } else if (officeBMarkerRef.current) {
      officeBMarkerRef.current.remove();
      officeBMarkerRef.current = null;
    }
    prevHasOfficeBRef.current = isDual;
  }, [office.lat, office.lng, officeB, activeOfficeSlot, lang]);

  // Fly smoothly to a specific building when picked from Sweet-Spot Chart or Shortlist Modal
  useEffect(() => {
    if (!mapRef.current || !focusTarget) return;
    const zoom = Math.max(mapRef.current.getZoom(), 14);
    mapRef.current.flyTo([focusTarget.lat, focusTarget.lng], zoom, {
      animate: true,
      duration: 0.55,
    });
  }, [focusTarget]);

  // Render full Bangkok rail transit lines with official colors (Red, Green, Gold, Blue, Purple, Yellow, Pink, ARL)
  useEffect(() => {
    const layer = linesLayerRef.current;
    const renderer = canvasRendererRef.current;
    if (!layer || !renderer) return;
    layer.clearLayers();

    if (allStations.length === 0 || networkEdges.length === 0) return;

    const hasHighlight = highlightedSet.size > 0;
    const dimmedEdges: NetworkEdge[] = [];
    const activeEdges: NetworkEdge[] = [];
    const transferEdges: NetworkEdge[] = [];

    for (const edge of networkEdges) {
      if (edge.is_transfer) {
        transferEdges.push(edge);
        continue;
      }
      const lineKey = normalizeLineKey(edge.line_code);
      if (!hasHighlight || highlightedSet.has(lineKey)) {
        activeEdges.push(edge);
      } else {
        dimmedEdges.push(edge);
      }
    }

    // 1. Draw dimmed (non-highlighted) lines underneath (still clickable via wide invisible hit target!)
    for (const edge of dimmedEdges) {
      const a = stationsById.get(edge.from);
      const b = stationsById.get(edge.to);
      if (!a || !b) continue;
      const lineKey = normalizeLineKey(edge.line_code);
      const meta = getLineMeta(lineKey);
      const coords: [number, number][] = [
        [a.lat, a.lng],
        [b.lat, b.lng],
      ];
      L.polyline(coords, {
        renderer,
        color: meta.color,
        weight: 2.25,
        opacity: 0.2,
        interactive: false,
      }).addTo(layer);

      const hitTarget = L.polyline(coords, {
        renderer,
        color: meta.color,
        weight: 14,
        opacity: 0,
      });
      hitTarget.bindTooltip(
        `<div style="font-size:11px;line-height:1.35"><strong style="color:${meta.color}">${meta.nameTH}</strong><br/><span style="color:#64748b">คลิกเพื่อดูข้อมูลสายนี้</span></div>`,
        { sticky: true, direction: 'top' }
      );
      hitTarget.on('click', (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e);
        setClickedLinePin({ lineKey, lat: e.latlng.lat, lng: e.latlng.lng });
        onInspectLineRef.current(lineKey);
      });
      hitTarget.addTo(layer);
    }

    // 2. Draw interchange transfer connectors
    for (const edge of transferEdges) {
      const a = stationsById.get(edge.from);
      const b = stationsById.get(edge.to);
      if (!a || !b) continue;
      const touchesHighlight =
        !hasHighlight ||
        highlightedSet.has(normalizeLineKey(a.line_code)) ||
        highlightedSet.has(normalizeLineKey(b.line_code));
      L.polyline(
        [
          [a.lat, a.lng],
          [b.lat, b.lng],
        ],
        {
          renderer,
          color: '#475569',
          weight: touchesHighlight ? 2.5 : 1.5,
          dashArray: '3, 4',
          opacity: touchesHighlight ? 0.65 : 0.15,
          interactive: false,
        }
      ).addTo(layer);
    }

    // 3. Draw active / highlighted transit lines with crisp white casing + glow
    for (const edge of activeEdges) {
      const a = stationsById.get(edge.from);
      const b = stationsById.get(edge.to);
      if (!a || !b) continue;
      const meta = getLineMeta(edge.line_code);
      const coords: [number, number][] = [
        [a.lat, a.lng],
        [b.lat, b.lng],
      ];

      if (hasHighlight) {
        // Outer luminous highlight glow for selected transit lines
        L.polyline(coords, {
          renderer,
          color: meta.glowColor,
          weight: 12,
          opacity: 0.36,
          lineCap: 'round',
          interactive: false,
        }).addTo(layer);

        // Crisp white inner casing
        L.polyline(coords, {
          renderer,
          color: '#ffffff',
          weight: 7.5,
          opacity: 0.95,
          lineCap: 'round',
          interactive: false,
        }).addTo(layer);
      } else {
        // Subtle white casing so every colored line stays legible over OSM roads
        L.polyline(coords, {
          renderer,
          color: '#ffffff',
          weight: 5,
          opacity: 0.72,
          lineCap: 'round',
          interactive: false,
        }).addTo(layer);
      }

      L.polyline(coords, {
        renderer,
        color: meta.color,
        weight: hasHighlight ? 5 : 3.2,
        opacity: hasHighlight ? 1 : 0.85,
        lineCap: 'round',
        interactive: false,
      }).addTo(layer);

      const lineKey = normalizeLineKey(edge.line_code);
      const hitTarget = L.polyline(coords, {
        renderer,
        color: meta.color,
        weight: 16,
        opacity: 0,
      });
      hitTarget.bindTooltip(
        `<div style="font-size:11px;line-height:1.35"><strong style="color:${meta.color}">${meta.nameTH}</strong><br/><span style="color:#64748b">คลิกเพื่อดูข้อมูลสายและสถานี</span></div>`,
        { sticky: true, direction: 'top' }
      );
      hitTarget.on('click', (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e);
        setClickedLinePin({ lineKey, lat: e.latlng.lat, lng: e.latlng.lng });
        onInspectLineRef.current(lineKey);
      });
      hitTarget.addTo(layer);
    }

    // 4. Draw clickable station nodes along lines (highlighting active lines & selected station)
    for (const st of allStations) {
      const lineKey = normalizeLineKey(st.line_code);
      const meta = getLineMeta(st.line_code);
      const isHighlighted = hasHighlight && highlightedSet.has(lineKey);
      const isDimmed = hasHighlight && !isHighlighted;
      const isPicked = st.id === selectedStationId;
      const rs = reachableById.get(st.id);
      const code = getStationShortCode(st.id);

      const dot = L.circleMarker([st.lat, st.lng], {
        renderer,
        radius: isPicked ? 7.5 : isHighlighted ? 5.5 : 3.5,
        color: isPicked ? '#1e1b4b' : isHighlighted ? meta.color : '#ffffff',
        weight: isPicked ? 3 : isHighlighted ? 2.5 : 1.5,
        fillColor: isHighlighted ? '#ffffff' : meta.color,
        fillOpacity: isDimmed ? 0.25 : 0.96,
        opacity: isDimmed ? 0.25 : 1,
      });

      const sp = rs?.station_portal_prices;
      const portalLines: string[] = [];
      if (sp?.condo) {
        portalLines.push(
          `<span style="color:#0369a1;font-weight:600">คอนโด ฿${sp.condo.p25_monthly_thb.toLocaleString()}–฿${sp.condo.p75_monthly_thb.toLocaleString()}/ด.</span> <span style="color:#64748b">(PropertyHub)</span>`
        );
      }
      if (sp?.apartment) {
        portalLines.push(
          `<span style="color:#0f766e;font-weight:600">อพาร์ตเมนต์ ฿${sp.apartment.p25_monthly_thb.toLocaleString()}–฿${sp.apartment.p75_monthly_thb.toLocaleString()}/ด.</span> <span style="color:#64748b">(RentHub)</span>`
        );
      }
      const commuteLine = rs
        ? `<div style="margin-top:2px">ถึงออฟฟิศ ~<strong>${rs.commute_minutes} นาที</strong> • ค่าโดยสาร ฿${rs.one_way_fare_thb} ${rs.transfers > 0 ? `• เปลี่ยนสาย ${rs.transfers} ครั้ง` : '• ต่อเดียว'}</div>`
        : '';
      const benchLine = portalLines.length > 0 ? `<div style="margin-top:2px">${portalLines.join('<br/>')}</div>` : '';

      dot.bindTooltip(
        `<div style="font-size:12px;line-height:1.4">
          <div style="display:flex;align-items:center;gap:6px">
            <span style="display:inline-block;padding:1px 5px;border-radius:4px;font-family:monospace;font-size:10px;font-weight:700;background:${meta.color};color:${meta.textOnColor}">${code}</span>
            <strong>${st.name_th}</strong> <span style="color:#64748b">(${st.name_en})</span>
          </div>
          <div style="font-size:11px;color:${meta.color};font-weight:600">${meta.nameTH}</div>
          ${commuteLine}${benchLine}
          <div style="margin-top:2px;font-size:10px;color:#64748b">คลิกเพื่อตั้งสถานีนี้เป็นจุดหมายค้นหา</div>
        </div>`,
        { direction: 'top', offset: [0, -6] }
      );

      dot.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        onSelectStationRef.current(st);
      });

      dot.addTo(layer);
    }
  }, [allStations, networkEdges, highlightedSet, selectedStationId, stationsById, reachableById]);

  // Smoothly fit bounds only when the user explicitly clicks a line pill in the Highlight Bar
  useEffect(() => {
    if (!mapRef.current || lineFitTick === 0 || highlightedLines.length === 0) return;

    const targetPoints: [number, number][] = [];
    for (const st of allStations) {
      if (highlightedSet.has(normalizeLineKey(st.line_code))) {
        targetPoints.push([st.lat, st.lng]);
      }
    }
    if (targetPoints.length >= 2) {
      mapRef.current.fitBounds(L.latLngBounds(targetPoints), {
        paddingTopLeft: [36, 108],
        paddingBottomRight: [36, 48],
        maxZoom: 13,
        animate: true,
        duration: 0.45,
      });
    }
  }, [lineFitTick]);

  // Render color-coded reachable station zones
  useEffect(() => {
    const layer = zonesLayerRef.current;
    const renderer = canvasRendererRef.current;
    if (!layer || !renderer) return;
    layer.clearLayers();

    const hasHighlight = highlightedSet.size > 0;

    for (const rs of reachableStations) {
      const lineKey = normalizeLineKey(rs.station.line_code);
      if (hasHighlight && filterByHighlightedLines && !highlightedSet.has(lineKey)) {
        continue;
      }
      const color = ZONE_HEX[rs.zone_color] || '#64748b';
      const opLabel = OPERATOR_LABEL[rs.station.operator] || rs.station.operator;
      const dimmed = hasHighlight && !highlightedSet.has(lineKey);

      const circle = L.circle([rs.station.lat, rs.station.lng], {
        renderer,
        radius: 520,
        color,
        weight: dimmed ? 0.75 : 1.25,
        opacity: dimmed ? 0.2 : 0.48,
        fillColor: color,
        fillOpacity: dimmed ? 0.05 : 0.13,
      });

      const sp = rs.station_portal_prices;
      const portalLines: string[] = [];
      if (sp?.condo) {
        portalLines.push(
          `<span style="color:#0369a1;font-weight:600">คอนโด ฿${sp.condo.p25_monthly_thb.toLocaleString()}–฿${sp.condo.p75_monthly_thb.toLocaleString()}/ด.</span> <span style="color:#64748b">(PropertyHub)</span>`
        );
      }
      if (sp?.apartment) {
        portalLines.push(
          `<span style="color:#0f766e;font-weight:600">อพาร์ตเมนต์ ฿${sp.apartment.p25_monthly_thb.toLocaleString()}–฿${sp.apartment.p75_monthly_thb.toLocaleString()}/ด.</span> <span style="color:#64748b">(RentHub)</span>`
        );
      }
      const benchLine = portalLines.length > 0 ? `<br/>${portalLines.join('<br/>')}` : '';

      const commuteInfo =
        rs.commute_b_minutes !== undefined
          ? `ถึงงาน A ~<strong>${rs.commute_minutes} น.</strong> • ถึงงาน B ~<strong>${rs.commute_b_minutes} น.</strong>`
          : `ถึงออฟฟิศ ~<strong>${rs.commute_minutes} นาที</strong> • ค่าโดยสาร ฿${rs.one_way_fare_thb} ${
              rs.transfers > 0 ? `• เปลี่ยนสาย ${rs.transfers} ครั้ง` : '• ต่อเดียว'
            }`;

      circle.bindTooltip(
        `<div style="font-size:12px;line-height:1.4">
          <strong>${opLabel} ${rs.station.name_th}</strong> (${rs.station.name_en})<br/>
          ${commuteInfo}${benchLine}
        </div>`,
        { direction: 'top', sticky: true }
      );
      circle.addTo(layer);
    }
  }, [reachableStations, highlightedSet, filterByHighlightedLines]);

  // Render listing pins: Smart Clustering (zoom <= 13) + Airbnb Price Pills / 60fps Canvas Dots
  useEffect(() => {
    const layer = listingsLayerRef.current;
    const renderer = canvasRendererRef.current;
    const map = mapRef.current;
    if (!layer || !renderer || !map) return;
    layer.clearLayers();

    const compareSet = new Set(compareIds);
    const pinnedIds = new Set<string>(compareIds);
    for (const sid of savedIds) pinnedIds.add(sid);
    if (selectedListingId) pinnedIds.add(selectedListingId);

    const buildListingTooltipHtml = (item: ListingResult): string => {
      const isSaved = savedIds.has(item.id);
      const isDual = Boolean(item.commute_b);
      const rent = getListingRentRange(item);
      const isVerified = rent !== null && item.price_status === 'verified';
      const stBench = item.station_rent_benchmark;
      const opLabel = OPERATOR_LABEL[item.origin_station.operator] || item.origin_station.operator;
      const isDirect = item.route.station_ids.length <= 1;
      const walkLabel = isDirect
        ? lang === 'en'
          ? `Direct ~${item.home_access.distance_m}m`
          : `ตรงถึงออฟฟิศ ~${item.home_access.distance_m} ม.`
        : item.home_access.distance_source === 'osrm_foot'
          ? lang === 'en'
            ? `${item.home_access.distance_m}m walk`
            : `เดินตามถนน ${item.home_access.distance_m} ม.`
          : `~${item.home_access.distance_m} ${lang === 'en' ? 'm' : 'ม.'}`;
      const commute = isDual
        ? item.combined_monthly_commute_thb ?? item.cost.monthly_commute_thb
        : item.cost.monthly_commute_thb;
      let priceLine = `<div>${
        isDual
          ? lang === 'en'
            ? '2P commute'
            : 'ค่าเดินทางรวม 2 คน'
          : lang === 'en'
            ? 'Commute'
            : 'ค่าเดินทาง'
      } <strong>฿${commute.toLocaleString()}${lang === 'en' ? '/mo' : '/ด.'}</strong></div>`;
      if (rent) {
        const total = item.monthly_total_thb ?? rent.median + commute;
        const source = escapeHtml(rent.source);
        const snapshot = formatRentSnapshotDate(rent.updatedAt);
        const label = isVerified
          ? source
          : lang === 'en'
            ? `Ref. rent (${source})`
            : `ค่าเช่าอ้างอิง (${source})`;
        priceLine = `<div>${label} <strong>฿${rent.median.toLocaleString()}${lang === 'en' ? '/mo' : '/ด.'}</strong>${snapshot ? ` · ${snapshot}` : ''}</div>`;
        priceLine += `<div>${
          isDual
            ? lang === 'en'
              ? 'Rent + 2P fare'
              : 'เช่า + เดินทาง 2 คน'
            : lang === 'en'
              ? 'Rent + commute'
              : 'เช่า + เดินทาง'
        } <strong>${isVerified ? '' : '~'}฿${total.toLocaleString()}${lang === 'en' ? '/mo' : '/ด.'}</strong></div>`;
        if (rent.min < rent.max) {
          priceLine += `<div>${lang === 'en' ? 'Total range' : 'ช่วงยอดรวม'} ฿${(rent.min + commute).toLocaleString()}–฿${(rent.max + commute).toLocaleString()}${lang === 'en' ? '/mo' : '/ด.'}</div>`;
        }
      } else if (stBench) {
        priceLine += `<div style="color:#0369a1">${lang === 'en' ? 'Area ref.' : 'ค่าเช่าอ้างอิงรอบสถานี'} ฿${stBench.p25_monthly_thb.toLocaleString()}–฿${stBench.p75_monthly_thb.toLocaleString()} (${escapeHtml(stBench.source)})</div>`;
      }

      const titleText = escapeHtml(getListingDisplayTitle(item, lang));
      const stName = escapeHtml(getStationDisplayName(item.origin_station, lang));
      const walkScoreLine = item.amenities
        ? `<div style="font-size:10px;color:#059669;font-weight:600;margin-top:1px">${
            lang === 'en'
              ? `Walkability ${item.amenities.score}/100`
              : `คะแนนทำเล ${item.amenities.score}/100`
          }${item.amenities.conv_m ? ` • 7-11 ${item.amenities.conv_m}m` : ''}</div>`
        : '';

      const commuteSubLine = item.commute_b
        ? `<span style="color:#4338ca;font-weight:700">${lang === 'en' ? 'A' : 'งาน A'}: ${item.cost.one_way_minutes} ${lang === 'en' ? 'min' : 'น.'}</span> • <span style="color:#be123c;font-weight:700">${lang === 'en' ? 'B' : 'งาน B'}: ${item.commute_b.cost.one_way_minutes} ${lang === 'en' ? 'min' : 'น.'}</span>`
        : `${item.cost.one_way_minutes} ${lang === 'en' ? 'min/trip' : 'นาที/เที่ยว'} • ${isDirect ? walkLabel : `${opLabel} ${stName} (${walkLabel})`}`;

      return `<div style="font-size:12px;line-height:1.4">
        <div style="font-weight:700">${isSaved ? '❤️ ' : ''}${titleText}</div>
        ${priceLine}
        <div style="font-size:11px;color:#334155">${commuteSubLine}</div>
        ${walkScoreLine}
      </div>`;
    };

    const addCanvasDot = (item: ListingResult, compactOverflow = false) => {
      const isSelected = item.id === selectedListingId;
      const isCompared = compareSet.has(item.id);
      const isSaved = savedIds.has(item.id);
      const rent = getListingRentRange(item);
      const isVerified = rent !== null && item.price_status === 'verified';
      const isBuildingMarket = rent !== null && !isVerified;
      const color = ZONE_HEX[item.zone_color] || '#475569';

      const radius = compactOverflow
        ? 4.25
        : isSelected
          ? 9.5
          : isCompared || isSaved
            ? 8
            : isVerified
              ? 6.5
              : isBuildingMarket
                ? 6
                : 5;

      const marker = L.circleMarker([item.lat, item.lng], {
        renderer,
        radius,
        color: isSelected
          ? '#1e1b4b'
          : isSaved
            ? '#e11d48'
            : isCompared
              ? '#4f46e5'
              : compactOverflow
                ? '#ffffff'
                : isVerified
                  ? '#059669'
                  : isBuildingMarket
                    ? '#0d9488'
                    : '#ffffff',
        weight: compactOverflow ? 1.25 : isSelected || isCompared || isSaved ? 3 : 1.75,
        fillColor: color,
        fillOpacity: compactOverflow ? 0.82 : isSelected || isCompared || isSaved ? 1 : 0.88,
      });

      marker.bindTooltip(buildListingTooltipHtml(item), { direction: 'top', offset: [0, -6] });
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        onSelectListing(item);
      });
      marker.addTo(layer);
    };

    const addAirbnbPricePill = (item: ListingResult) => {
      const isSelected = item.id === selectedListingId;
      const isCompared = compareSet.has(item.id);
      const isSaved = savedIds.has(item.id);
      const color = ZONE_HEX[item.zone_color] || '#475569';
      const pill = formatListingPricePill(item, lang);

      const classes = ['bkk-price-pill'];
      if (!pill.hasRent) classes.push('bkk-price-pill--fallback');
      if (isSelected) classes.push('bkk-price-pill--selected');
      else if (isSaved) classes.push('bkk-price-pill--saved');
      else if (isCompared) classes.push('bkk-price-pill--compared');

      const prefix = isSaved
        ? `<span style="font-size:9.5px;line-height:1">❤️</span>`
        : `<span class="bkk-price-pill-dot" style="background:${color}"></span>`;

      const icon = L.divIcon({
        className: 'bkk-price-pill-wrap',
        html: `<div class="${classes.join(' ')}" data-listing-id="${item.id}">${prefix}<span>${pill.text}</span></div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const zIndexOffset = isSelected
        ? 1050
        : isSaved || isCompared
          ? 770
          : pill.hasRent
            ? 680
            : 620;

      const marker = L.marker([item.lat, item.lng], {
        icon,
        zIndexOffset,
      });

      marker.bindTooltip(buildListingTooltipHtml(item), { direction: 'top', offset: [0, -14] });
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        onSelectListing(item);
      });
      marker.addTo(layer);
    };

    const isClustered = shouldClusterListings(listings.length, mapViewport.zoom);

    if (isClustered) {
      const { clusters, singles } = clusterListingsByGrid(
        listings,
        mapViewport.zoom,
        pinnedIds
      );

      for (const cl of clusters) {
        const color = ZONE_HEX[cl.zoneColor] || '#10b981';
        const stName = escapeHtml(getStationDisplayName(cl.topStation, lang));
        const opLabel = OPERATOR_LABEL[cl.topStation.operator] || cl.topStation.operator;
        const rentCompact = cl.medianRent > 0 ? formatCompactBaht(cl.medianRent) : '';
        const showRent = pinMode === 'price' && Boolean(rentCompact);
        const showTime = pinMode === 'time';

        const pillHtml = showRent
          ? `<div class="bkk-cluster-pill" style="--cluster-color:${color}" data-cluster-id="${cl.id}">
              <span class="bkk-cluster-count">${cl.count}</span>
              <span class="bkk-cluster-rent">~${rentCompact}</span>
            </div>`
          : showTime
            ? `<div class="bkk-cluster-pill" style="--cluster-color:${color}" data-cluster-id="${cl.id}">
                <span class="bkk-cluster-count">${cl.count}</span>
                <span class="bkk-cluster-rent">${cl.medianMinutes}${lang === 'en' ? 'm' : 'น.'}</span>
              </div>`
            : `<div class="bkk-cluster-pill bkk-cluster-pill--compact" style="--cluster-color:${color}" data-cluster-id="${cl.id}">
                <span class="bkk-cluster-count">${cl.count}</span>
              </div>`;

        const clusterMarker = L.marker([cl.lat, cl.lng], {
          icon: L.divIcon({
            className: 'bkk-price-pill-wrap',
            html: pillHtml,
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          }),
          zIndexOffset: 700,
        });

        const rentSummary =
          cl.medianRent > 0
            ? `<div>${lang === 'en' ? 'Median rent' : 'ค่าเช่ากลาง'} <strong>~฿${cl.medianRent.toLocaleString()}${lang === 'en' ? '/mo' : '/ด.'}</strong></div>`
            : '';

        clusterMarker.bindTooltip(
          `<div style="font-size:12px;line-height:1.4">
            <div style="font-weight:700">${cl.count} ${lang === 'en' ? 'places' : 'ที่พัก'} · ${opLabel} ${stName}</div>
            ${rentSummary}
            <div style="font-size:11px;color:#334155">${
              lang === 'en'
                ? `Fastest ${cl.minMinutes} min · Median ${cl.medianMinutes} min`
                : `เร็วสุด ${cl.minMinutes} นาที · เฉลี่ย ${cl.medianMinutes} นาที`
            }</div>
            <div style="margin-top:2px;font-size:10px;color:#4f46e5;font-weight:600">${
              lang === 'en' ? 'Click to zoom in & view individual prices' : 'คลิกเพื่อซูมดูป้ายราคารายตึก'
            }</div>
          </div>`,
          { direction: 'top', offset: [0, -14] }
        );

        clusterMarker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          const spanLat = cl.bounds.maxLat - cl.bounds.minLat;
          const spanLng = cl.bounds.maxLng - cl.bounds.minLng;
          const targetZoom = Math.max(map.getZoom() + 2, 14);
          if (spanLat > 0.002 || spanLng > 0.002) {
            map.fitBounds(
              [
                [cl.bounds.minLat, cl.bounds.minLng],
                [cl.bounds.maxLat, cl.bounds.maxLng],
              ],
              { padding: [64, 64], maxZoom: Math.max(targetZoom, 15), animate: true, duration: 0.45 }
            );
          } else {
            map.flyTo([cl.lat, cl.lng], Math.max(targetZoom, 15), { animate: true, duration: 0.45 });
          }
        });

        clusterMarker.addTo(layer);
      }

      // Render unclustered singles & pinned listings prominently
      for (const item of singles) {
        if (pinMode === 'price' || item.id === selectedListingId) {
          addAirbnbPricePill(item);
        } else {
          addCanvasDot(item, false);
        }
      }
      return;
    }

    if (pinMode === 'price') {
      const { pills, overflowDots } = selectVisiblePricePills(
        listings,
        mapViewport.zoom,
        mapViewport.bounds,
        selectedListingId,
        savedIds,
        compareSet,
        85
      );
      // Draw crowded overflow dots underneath first so clean pills sit crisply on top
      for (const item of overflowDots) {
        addCanvasDot(item, true);
      }
      for (const item of pills) {
        addAirbnbPricePill(item);
      }
    } else {
      // Pure 60fps commute-zone dots (draw selected/saved/compared last so they sit on top)
      const regular: ListingResult[] = [];
      const highlighted: ListingResult[] = [];
      for (const item of listings) {
        if (pinnedIds.has(item.id)) highlighted.push(item);
        else regular.push(item);
      }
      for (const item of regular) addCanvasDot(item, false);
      for (const item of highlighted) addCanvasDot(item, false);
    }
  }, [
    listings,
    selectedListingId,
    compareIds,
    savedIds,
    onSelectListing,
    lang,
    pinMode,
    mapViewport.zoom,
    mapViewport.bounds,
  ]);

  // Draw walkable radius rings (500m & walkMaxM) + real OSM nearby POI pins around selected building
  useEffect(() => {
    const layer = selectedContextLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (!selectedListingId || !showWalkContext) return;
    const selected = listings.find((l) => l.id === selectedListingId);
    if (!selected) return;

    const addRadiusRing = (
      radiusM: number,
      color: string,
      fillOpacity: number,
      dashArray: string,
      label: string
    ) => {
      L.circle([selected.lat, selected.lng], {
        radius: radiusM,
        color,
        weight: 1.75,
        opacity: 0.72,
        dashArray,
        fillColor: color,
        fillOpacity,
        interactive: false,
      }).addTo(layer);

      const labelLat = selected.lat + radiusM / 111320;
      L.marker([labelLat, selected.lng], {
        icon: L.divIcon({
          className: 'bkk-price-pill-wrap',
          html: `<div class="bkk-radius-label" data-walk-ring="${radiusM}">${label}</div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        }),
        interactive: false,
        zIndexOffset: 520,
      }).addTo(layer);
    };

    // Inner comfortable 500m (~6 min walk) ring
    addRadiusRing(
      500,
      '#10b981',
      0.06,
      '6, 5',
      lang === 'en' ? '500m · ~6 min walk' : 'เดิน 500 ม. (~6 น.)'
    );

    // Outer user walkMaxM ring (if different from 500m)
    if (walkMaxM >= 400 && Math.abs(walkMaxM - 500) >= 100) {
      const approxMin = Math.max(4, Math.round(walkMaxM / 78));
      addRadiusRing(
        walkMaxM,
        '#6366f1',
        0.025,
        '4, 6',
        lang === 'en' ? `${walkMaxM}m · ~${approxMin} min` : `${walkMaxM} ม. (~${approxMin} น.)`
      );
    }

    // Real nearby OpenStreetMap POI markers (7-11, Supermarket, Mall, Park, Hospital)
    const am = selected.amenities;
    if (!am) return;

    const poiSpecs: Array<{
      key: string;
      emoji: string;
      color: string;
      catTH: string;
      catEN: string;
      distM?: number;
      lat?: number;
      lng?: number;
      nameTH?: string;
      nameEN?: string;
      maxShowM: number;
    }> = [
      {
        key: 'conv',
        emoji: '🏪',
        color: '#059669',
        catTH: 'ร้านสะดวกซื้อ',
        catEN: 'Convenience',
        distM: am.conv_m,
        lat: am.conv_lat,
        lng: am.conv_lng,
        nameTH: am.conv_th,
        nameEN: am.conv_en,
        maxShowM: 900,
      },
      {
        key: 'super',
        emoji: '🛒',
        color: '#0284c7',
        catTH: 'ซูเปอร์มาร์เก็ต',
        catEN: 'Supermarket',
        distM: am.super_m,
        lat: am.super_lat,
        lng: am.super_lng,
        nameTH: am.super_th,
        nameEN: am.super_en,
        maxShowM: 1400,
      },
      {
        key: 'mall',
        emoji: '🛍️',
        color: '#7c3aed',
        catTH: 'ห้างสรรพสินค้า',
        catEN: 'Mall',
        distM: am.mall_m,
        lat: am.mall_lat,
        lng: am.mall_lng,
        nameTH: am.mall_th,
        nameEN: am.mall_en,
        maxShowM: 2000,
      },
      {
        key: 'park',
        emoji: '🌳',
        color: '#16a34a',
        catTH: 'สวนสาธารณะ',
        catEN: 'Park',
        distM: am.park_m,
        lat: am.park_lat,
        lng: am.park_lng,
        nameTH: am.park_th,
        nameEN: am.park_en,
        maxShowM: 1800,
      },
      {
        key: 'hosp',
        emoji: '🏥',
        color: '#e11d48',
        catTH: 'โรงพยาบาล',
        catEN: 'Hospital',
        distM: am.hosp_m,
        lat: am.hosp_lat,
        lng: am.hosp_lng,
        nameTH: am.hosp_th,
        nameEN: am.hosp_en,
        maxShowM: 2200,
      },
    ];

    for (const poi of poiSpecs) {
      if (!poi.distM || !poi.lat || !poi.lng || poi.distM > poi.maxShowM) continue;
      const fullName =
        pickText(lang, poi.nameTH, poi.nameEN) || (lang === 'en' ? poi.catEN : poi.catTH);
      const shortName = escapeHtml(shortPoiLabel(fullName, 14));
      const distText =
        poi.distM >= 1000
          ? `${(poi.distM / 1000).toFixed(1)} ${lang === 'en' ? 'km' : 'กม.'}`
          : `${poi.distM} ${lang === 'en' ? 'm' : 'ม.'}`;

      L.polyline(
        [
          [selected.lat, selected.lng],
          [poi.lat, poi.lng],
        ],
        {
          color: poi.color,
          weight: 1.5,
          opacity: 0.42,
          dashArray: '3, 5',
          interactive: false,
        }
      ).addTo(layer);

      const poiMarker = L.marker([poi.lat, poi.lng], {
        icon: L.divIcon({
          className: 'bkk-price-pill-wrap',
          html: `<div class="bkk-poi-pin" style="--poi-color:${poi.color}" data-poi-kind="${poi.key}"><span>${poi.emoji}</span><span>${shortName}</span></div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        }),
        zIndexOffset: 650,
      });

      poiMarker.bindTooltip(
        `<div style="font-size:11.5px;line-height:1.35">
          <div style="font-weight:700">${poi.emoji} ${escapeHtml(fullName)}</div>
          <div style="color:#475569">${lang === 'en' ? poi.catEN : poi.catTH} · ${lang === 'en' ? `~${distText} walk` : `เดิน ~${distText}`}</div>
        </div>`,
        { direction: 'top', offset: [0, -12] }
      );
      poiMarker.addTo(layer);
    }
  }, [selectedListingId, listings, showWalkContext, walkMaxM, lang]);

  // Draw highlighted multi-color transit route(s) for the currently selected listing (supports Dual A + B!)
  useEffect(() => {
    const layer = routeLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (!selectedListingId) return;
    const selected = listings.find((l) => l.id === selectedListingId);
    if (!selected) return;

    const drawRouteLeg = (
      targetOffice: OfficePoint,
      originStation: Station,
      destStation: Station,
      stationIds: string[],
      variant: 'A' | 'B'
    ) => {
      const feederColor = variant === 'B' ? '#e11d48' : '#334155';
      const haloColor = variant === 'B' ? '#ffe4e6' : '#ffffff';

      if (stationIds.length <= 1) {
        L.polyline(
          [
            [selected.lat, selected.lng],
            [targetOffice.lat, targetOffice.lng],
          ],
          {
            color: variant === 'B' ? '#e11d48' : '#4f46e5',
            weight: 3.5,
            dashArray: variant === 'B' ? '4, 7' : '6, 6',
            opacity: 0.92,
          }
        ).addTo(layer);
        return;
      }

      // Home -> Origin station feeder leg
      L.polyline(
        [
          [selected.lat, selected.lng],
          [originStation.lat, originStation.lng],
        ],
        { color: feederColor, weight: 3, dashArray: '5, 6', opacity: 0.88 }
      ).addTo(layer);

      // Rail legs colored by each transit line's official color
      for (let i = 0; i < stationIds.length - 1; i++) {
        const a = stationsById.get(stationIds[i]);
        const b = stationsById.get(stationIds[i + 1]);
        if (!a || !b) continue;

        const isCrossSystemTransfer = a.operator !== b.operator;
        const coords: [number, number][] = [
          [a.lat, a.lng],
          [b.lat, b.lng],
        ];

        if (isCrossSystemTransfer) {
          L.polyline(coords, {
            color: haloColor,
            weight: 7,
            opacity: 0.9,
          }).addTo(layer);
          L.polyline(coords, {
            color: feederColor,
            weight: 3.5,
            dashArray: '4, 5',
            opacity: 0.95,
          }).addTo(layer);
        } else {
          const lineKey = resolveRouteSegmentLineKey(a, b);
          const meta = getLineMeta(lineKey);
          L.polyline(coords, {
            color: haloColor,
            weight: variant === 'B' ? 10.5 : 9.5,
            opacity: 0.95,
            lineCap: 'round',
          }).addTo(layer);
          if (variant === 'B') {
            L.polyline(coords, {
              color: '#e11d48',
              weight: 7.5,
              opacity: 0.65,
              lineCap: 'round',
            }).addTo(layer);
          }
          L.polyline(coords, {
            color: meta.color,
            weight: variant === 'B' ? 4.5 : 6,
            dashArray: variant === 'B' ? '8, 6' : undefined,
            opacity: 1,
            lineCap: 'round',
          }).addTo(layer);
        }
      }

      // Dest station -> Office feeder leg
      L.polyline(
        [
          [destStation.lat, destStation.lng],
          [targetOffice.lat, targetOffice.lng],
        ],
        { color: feederColor, weight: 3, dashArray: '5, 6', opacity: 0.88 }
      ).addTo(layer);
    };

    // Draw Person B first (so Person A sits crisply on top if segments overlap)
    if (selected.commute_b && officeB) {
      drawRouteLeg(
        officeB,
        selected.commute_b.origin_station,
        selected.commute_b.dest_station,
        selected.commute_b.route.station_ids,
        'B'
      );
    }

    drawRouteLeg(
      office,
      selected.origin_station,
      selected.dest_station,
      selected.route.station_ids,
      'A'
    );
  }, [selectedListingId, listings, stationsById, office.lat, office.lng, officeB]);

  // Render Google Maps-style blue dot + GPS accuracy ring when user locates themselves
  useEffect(() => {
    const layer = userLocationLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!userLocation) return;

    if (userLocation.accuracy > 0 && userLocation.accuracy <= 2000) {
      L.circle([userLocation.lat, userLocation.lng], {
        radius: userLocation.accuracy,
        color: '#3b82f6',
        weight: 1,
        opacity: 0.45,
        fillColor: '#60a5fa',
        fillOpacity: 0.14,
        interactive: false,
      }).addTo(layer);
    }

    const blueDotIcon = L.divIcon({
      className: '',
      html: `<div class="user-location-dot" title="ตำแหน่งปัจจุบันของคุณ"></div>`,
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });

    const dot = L.marker([userLocation.lat, userLocation.lng], {
      icon: blueDotIcon,
      zIndexOffset: 900,
    });
    dot.bindTooltip(
      `<div style="font-size:11px"><strong>ตำแหน่งปัจจุบันของคุณ</strong>${
        userLocation.accuracy > 0 ? `<br/><span style="color:#64748b">ความแม่นยำ ±${Math.round(userLocation.accuracy)} ม.</span>` : ''
      }</div>`,
      { direction: 'top', offset: [0, -8] }
    );
    dot.addTo(layer);
  }, [userLocation]);

  // Render Google Maps-style colored pin + label on the clicked transit line
  useEffect(() => {
    const layer = linePinLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!inspectedLine || !clickedLinePin || clickedLinePin.lineKey !== inspectedLine) {
      return;
    }

    const meta = getLineMeta(inspectedLine);
    const pinIcon = L.divIcon({
      className: '',
      html: `<div style="display:flex;align-items:center;gap:6px;transform:translate(-10px,-14px);pointer-events:none;white-space:nowrap;">
        <span style="display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:9999px;background:${meta.color};border:2.5px solid #fff;box-shadow:0 4px 12px rgba(15,23,42,0.35);">
          <span style="width:6px;height:6px;border-radius:9999px;background:#fff;"></span>
        </span>
        <span style="padding:2px 8px;border-radius:9999px;background:rgba(15,23,42,0.86);color:#fff;font-size:11px;font-weight:700;box-shadow:0 4px 12px rgba(15,23,42,0.28);backdrop-filter:blur(4px);">${meta.nameEN}</span>
      </div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    });
    L.marker([clickedLinePin.lat, clickedLinePin.lng], {
      icon: pinIcon,
      interactive: false,
      zIndexOffset: 850,
    }).addTo(layer);
  }, [inspectedLine, clickedLinePin]);

  const handleZoomToInspectedLine = () => {
    if (!mapRef.current || !inspectedLine) return;
    const pts: [number, number][] = [];
    for (const st of allStations) {
      if (normalizeLineKey(st.line_code) === inspectedLine) {
        pts.push([st.lat, st.lng]);
      }
    }
    if (pts.length >= 2) {
      mapRef.current.fitBounds(L.latLngBounds(pts), {
        paddingTopLeft: [360, 108],
        paddingBottomRight: [48, 48],
        maxZoom: 13,
        animate: true,
        duration: 0.45,
      });
    }
  };

  // Auto-dismiss geolocation status toast after 5 seconds
  useEffect(() => {
    if (!geoMessage) return;
    const t = window.setTimeout(() => setGeoMessage(null), 5000);
    return () => window.clearTimeout(t);
  }, [geoMessage]);

  const handleLocateCurrentPosition = () => {
    if (!('geolocation' in navigator)) {
      setGeoMessage({
        tone: 'error',
        text: 'เบราว์เซอร์นี้ไม่รองรับการระบุตำแหน่ง (ต้องเปิดผ่าน HTTPS หรือ localhost)',
      });
      return;
    }

    setLocating(true);
    setGeoMessage(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracy = pos.coords.accuracy || 0;
        setUserLocation({ lat, lng, accuracy });
        setLocating(false);

        const inGreaterBangkok =
          lat >= 13.45 && lat <= 14.12 && lng >= 100.25 && lng <= 100.98;

        if (mapRef.current) {
          mapRef.current.flyTo([lat, lng], Math.max(mapRef.current.getZoom(), 14), {
            animate: true,
            duration: 0.65,
          });
        }

        if (inGreaterBangkok) {
          skipNextPanRef.current = true;
          onLocateUser({ lat, lng });
        } else {
          setGeoMessage({
            tone: 'info',
            text: 'พบตำแหน่งปัจจุบันของคุณแล้ว แต่อยู่นอกเขต กทม.และปริมณฑล จึงยังคงจุดค้นหาเดิมไว้',
          });
        }
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoMessage({
            tone: 'error',
            text: 'กรุณาอนุญาตการเข้าถึงตำแหน่ง (Location) ในเบราว์เซอร์ก่อนใช้งานครับ',
          });
        } else if (err.code === err.TIMEOUT) {
          setGeoMessage({
            tone: 'error',
            text: 'ใช้เวลาระบุตำแหน่งนานเกินไป กรุณาลองกดอีกครั้งครับ',
          });
        } else {
          setGeoMessage({
            tone: 'error',
            text: 'ไม่สามารถระบุตำแหน่งได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง',
          });
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 30000,
      }
    );
  };

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" />

      {/* Floating Transit Line Highlight Bar (compact single-row glass bar so more of Bangkok breathes) */}
      <div className="absolute left-3 right-3 top-3 z-[450] max-w-[780px]">
        <div className="rounded-2xl border border-slate-200/80 bg-white/92 shadow-lg shadow-slate-900/6 backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
            <button
              type="button"
              onClick={() => setBarExpanded((prev) => !prev)}
              className="flex items-center gap-1.5 text-xs font-bold text-slate-800 transition hover:text-indigo-700"
            >
              <Layers className="h-3.5 w-3.5 text-indigo-600" />
              <span>{t('เส้นทางรถไฟฟ้า', 'Rail Lines')}</span>
              {highlightedLines.length > 0 && (
                <span className="rounded-full bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                  {highlightedLines.length} {t('สาย', 'lines')}
                </span>
              )}
              {barExpanded ? (
                <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              )}
            </button>

            <div className="flex items-center gap-1.5">
              {/* Airbnb-style Map Pin Display Mode Switcher */}
              <div
                role="group"
                aria-label={t('รูปแบบหมุดบนแผนที่', 'Map pin style')}
                className="inline-flex items-center rounded-full border border-slate-200/90 bg-slate-100/90 p-0.5 text-[10.5px] font-bold"
              >
                <button
                  type="button"
                  aria-pressed={pinMode === 'price'}
                  onClick={() => setPinMode('price')}
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 transition ${
                    pinMode === 'price'
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Tag className="h-2.5 w-2.5" />
                  <span>{t('ป้ายราคา', 'Prices')}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={pinMode === 'time'}
                  onClick={() => setPinMode('time')}
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 transition ${
                    pinMode === 'time'
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <CircleDot className="h-2.5 w-2.5" />
                  <span>{t('จุดเวลา', 'Time')}</span>
                </button>
              </div>

              {loading ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                  <Loader2 className="h-2.5 w-2.5 animate-spin" />
                  {t('กำลังอัปเดต...', 'Updating...')}
                </span>
              ) : (
                <span className="hidden rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-slate-600 sm:inline-flex">
                  {totalListingsCount.toLocaleString()} {t('ที่พัก', 'places')}
                </span>
              )}

              {highlightedLines.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={onToggleFilterByHighlightedLines}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                      filterByHighlightedLines
                        ? 'border-indigo-600 bg-indigo-600 text-white shadow-2xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Filter className="h-3 w-3" />
                    {t('เฉพาะสายนี้', 'This line only')}
                  </button>
                  <button
                    type="button"
                    onClick={onClearHighlightedLines}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                  >
                    <RotateCcw className="h-3 w-3" />
                    {t('ทุกสาย', 'All lines')}
                  </button>
                </>
              )}
            </div>
          </div>

          {barExpanded && (
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-t border-slate-100/90 px-2.5 py-1.5">
              {TRANSIT_LINES.map((line) => {
                const active = highlightedSet.has(line.key);
                return (
                  <button
                    key={line.key}
                    type="button"
                    title={lang === 'en' ? line.nameEN : line.nameTH}
                    onClick={() => onToggleHighlightLine(line.key)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold transition ${
                      active
                        ? 'shadow-sm ring-2 ring-slate-900/15'
                        : 'border border-slate-200/90 bg-white/90 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                    style={
                      active
                        ? {
                            backgroundColor: line.color,
                            color: line.textOnColor,
                          }
                        : undefined
                    }
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full ring-1 ring-black/10"
                      style={{
                        backgroundColor: active ? '#ffffff' : line.color,
                      }}
                    />
                    <span>{lang === 'en' ? line.shortLabelEN : line.shortLabelTH}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Geolocation Toast Notification */}
      {geoMessage && (
        <div
          className={`absolute bottom-14 left-3 right-16 z-[460] flex max-w-md items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium shadow-lg backdrop-blur-md sm:bottom-14 sm:right-auto ${
            geoMessage.tone === 'error'
              ? 'border-rose-200 bg-rose-50/95 text-rose-800'
              : 'border-blue-200 bg-blue-50/95 text-blue-800'
          }`}
        >
          <span>{geoMessage.text}</span>
          <button
            type="button"
            onClick={() => setGeoMessage(null)}
            aria-label="ปิดการแจ้งเตือน"
            className="shrink-0 rounded p-0.5 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Google Maps-style Bottom-Right Controls: Map Style + Current Location + Zoom Stack */}
      <div className="absolute bottom-7 right-3 z-[450] flex flex-col items-end gap-2">
        {/* Map Style Switcher (Street / Minimal / Satellite) */}
        <div className="relative">
          {styleMenuOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute bottom-0 right-12 w-48 overflow-hidden rounded-2xl border border-slate-200/90 bg-white/97 p-1.5 shadow-xl shadow-slate-900/15 backdrop-blur-md"
            >
              <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {t('รูปแบบแผนที่', 'Map Style')}
              </div>
              {MAP_STYLE_OPTIONS.map((opt) => {
                const active = mapStyle === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      setMapStyle(opt.key);
                      setStyleMenuOpen(false);
                    }}
                    className={`flex w-full flex-col rounded-xl px-2.5 py-1.5 text-left transition ${
                      active
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center justify-between text-xs font-bold">
                      <span>{t(opt.labelTH, opt.labelEN)}</span>
                      {active && <span className="h-1.5 w-1.5 rounded-full bg-indigo-600" />}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {t(opt.descTH, opt.descEN)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          <button
            type="button"
            onClick={() => setStyleMenuOpen((prev) => !prev)}
            title="เปลี่ยนรูปแบบแผนที่ (ปกติ / มินิมอล / ดาวเทียม)"
            aria-label="เปลี่ยนรูปแบบแผนที่"
            className={`flex h-10 w-10 items-center justify-center rounded-xl border bg-white/95 shadow-lg shadow-slate-900/12 backdrop-blur-md transition active:scale-95 ${
              styleMenuOpen || mapStyle !== 'street'
                ? 'border-indigo-200 text-indigo-600 hover:bg-indigo-50'
                : 'border-slate-200/90 text-slate-700 hover:bg-slate-50 hover:text-indigo-600'
            }`}
          >
            <MapIcon className="h-5 w-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleLocateCurrentPosition}
          disabled={locating}
          title="ระบุตำแหน่งปัจจุบันของฉัน"
          aria-label="ระบุตำแหน่งปัจจุบันของฉัน"
          className={`flex h-10 w-10 items-center justify-center rounded-xl border bg-white/95 shadow-lg shadow-slate-900/12 backdrop-blur-md transition active:scale-95 disabled:cursor-wait ${
            userLocation
              ? 'border-blue-200 text-blue-600 hover:bg-blue-50'
              : 'border-slate-200/90 text-slate-700 hover:bg-slate-50 hover:text-indigo-600'
          }`}
        >
          {locating ? (
            <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
          ) : (
            <LocateFixed className="h-5 w-5" />
          )}
        </button>

        <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-white/95 shadow-lg shadow-slate-900/12 backdrop-blur-md">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            title="ซูมเข้า"
            aria-label="ซูมเข้า"
            className="flex h-9 w-10 items-center justify-center border-b border-slate-100 text-slate-700 transition hover:bg-slate-50 hover:text-indigo-600 active:bg-slate-100"
          >
            <Plus className="h-4.5 w-4.5" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            title="ซูมออก"
            aria-label="ซูมออก"
            className="flex h-9 w-10 items-center justify-center text-slate-700 transition hover:bg-slate-50 hover:text-indigo-600 active:bg-slate-100"
          >
            <Minus className="h-4.5 w-4.5" />
          </button>
        </div>
      </div>

      {/* Floating Transit Line Info Card (lazy-loaded on line click) */}
      {inspectedLine && (
        <Suspense fallback={null}>
          <TransitLineInfoCard
            lineKey={inspectedLine}
            allStations={allStations}
            reachableStations={reachableStations}
            allListings={listings}
            selectedStationId={selectedStationId}
            filterOnly={filterByHighlightedLines && highlightedSet.has(inspectedLine)}
            onToggleFilterOnly={onToggleFilterByHighlightedLines}
            onZoomToLine={handleZoomToInspectedLine}
            onSelectStation={onSelectStation}
            onClose={() => {
              setClickedLinePin(null);
              onCloseInspectedLine();
            }}
          />
        </Suspense>
      )}

      {/* Floating Selected Building Preview Card on Map (Airbnb / Google Maps style) */}
      {!inspectedLine && selectedListingId && (() => {
        const picked = listings.find((item) => item.id === selectedListingId);
        if (!picked) return null;
        const isCompared = compareIds.includes(picked.id);
        return (
          <Suspense fallback={null}>
            <SelectedListingMapCard
              listing={picked}
              isSaved={savedIds.has(picked.id)}
              isCompared={isCompared}
              canCompareMore={compareIds.length < 3 || isCompared}
              showWalkContext={showWalkContext}
              onToggleWalkContext={() => setShowWalkContext((prev) => !prev)}
              onToggleSave={onToggleSave}
              onToggleCompare={onToggleCompare}
              onClose={onClearSelectedListing}
            />
          </Suspense>
        );
      })()}

      {/* Compact On-Map Travel Zone Legend & Quick Hint */}
      {!inspectedLine && !selectedListingId && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-[400] hidden items-center gap-3 rounded-full border border-slate-200/80 bg-white/90 px-3.5 py-1.5 text-[11px] text-slate-600 shadow-md shadow-slate-900/5 backdrop-blur-md sm:flex">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            ≤20 {t('น.', 'm')}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
            21–35 {t('น.', 'm')}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-orange-500" />
            36–45 {t('น.', 'm')}
          </span>
          <span className="h-3 w-px bg-slate-200" />
          <span className="text-slate-500">
            {officeB
              ? t(
                  'คลิกเส้นรถไฟฟ้าดูข้อมูลสาย หรือลากหมุด “งาน A / งาน B”',
                  'Click any rail line for details, or drag “Work A / Work B”'
                )
              : t(
                  'คลิกเส้นรถไฟฟ้าดูข้อมูลสาย หรือลากหมุด “งาน”',
                  'Click any rail line for details, or drag the “Work” pin'
                )}
          </span>
        </div>
      )}
    </div>
  );
}
