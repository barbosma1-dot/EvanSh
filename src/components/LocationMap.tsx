import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';

// Fix for default marker icons in Leaflet with Vite
// @ts-ignore
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
// @ts-ignore
import markerIcon from 'leaflet/dist/images/marker-icon.png';
// @ts-ignore
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

// @ts-ignore
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

import { MapPin, Navigation, Search, Target } from 'lucide-react';
import { cn } from '../lib/utils';

interface Contact {
  id: string;
  name: string;
  phone?: string;
  instagram?: string;
  address?: string;
  location?: {
    latitude: number;
    longitude: number;
  };
  created_at: any;
  created_by: string;
  mission_id: string;
  status?: string;
  evangelized_at?: any;
}

interface StrategyPoint {
  id: string;
  address: string;
  latitude: number;
  longitude: number;
  label: string;
  status: 'A realizar' | 'Realizado' | 'Cancelado';
  observations?: string;
  type: 'Rotineira' | 'Especial';
  date?: string;
  startTime?: string;
  endTime?: string;
  recurrence?: 'Nenhuma' | 'Semanal' | 'Quinzenal' | 'Mensal' | 'Bimestral' | 'Semestral';
  assignedUserIds?: string[];
  attendance?: Record<string, 'presente' | 'ausente'>;
  createdBy: string;
}

interface LocationMapProps {
  contacts: Contact[];
  strategyPoints?: StrategyPoint[];
}

// Component to handle map center and bounds
const MapUpdater: React.FC<{ contacts: Contact[], strategyPoints?: StrategyPoint[] }> = ({ contacts, strategyPoints = [] }) => {
  const map = useMap();

  useEffect(() => {
    if (contacts.length === 0 && strategyPoints.length === 0) return;

    const contactLocations = contacts
      .filter(c => c.location && c.location.latitude && c.location.longitude)
      .map(c => [c.location!.latitude, c.location!.longitude] as [number, number]);

    const strategyLocations = strategyPoints
      .map(p => [p.latitude, p.longitude] as [number, number]);

    const allLocations = [...contactLocations, ...strategyLocations];

    if (allLocations.length === 0) return;

    const bounds = L.latLngBounds(allLocations);
    map.fitBounds(bounds, { padding: [50, 50] });
  }, [contacts, strategyPoints, map]);

  return null;
};

const UserLocationButton: React.FC = () => {
  const map = useMap();
  const [locating, setLocating] = useState(false);

  const goToMyLocation = () => {
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        map.setView([latitude, longitude], 16, { animate: true });
        setLocating(false);
      },
      (error) => {
        console.error("Error getting location:", error);
        setLocating(false);
      },
      { enableHighAccuracy: true }
    );
  };

  return (
    <div className="leaflet-top leaflet-right" style={{ marginTop: '80px', marginRight: '10px' }}>
      <div className="leaflet-control leaflet-bar pointer-events-auto">
        <button
          type="button"
          onClick={goToMyLocation}
          disabled={locating}
          className="bg-white hover:bg-slate-50 w-10 h-10 flex items-center justify-center rounded-xl shadow-lg border border-slate-200 transition-all active:scale-95"
          title="Minha Localização"
        >
          {locating ? (
            <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-orange-500"></div>
          ) : (
            <Navigation className="w-5 h-5 text-orange-500" />
          )}
        </button>
      </div>
    </div>
  );
};

const getMarkerIcon = (status?: string, isStrategy?: boolean, strategyStatus?: string) => {
  let color = '#ef4444'; // red-500 (default/recusa)
  if (status === "Primeiro Contato") color = '#f97316'; // orange-500
  if (status === "Á Contactar") color = '#3b82f6'; // blue-500
  
  if (isStrategy) {
    color = '#f97316'; // orange-500 (A realizar)
    if (strategyStatus === 'Realizado') color = '#10b981'; // emerald-500
    if (strategyStatus === 'Cancelado') color = '#64748b'; // slate-500
  }

  return new L.DivIcon({
    className: 'custom-div-icon',
    html: `<div style="background-color: ${color}; width: ${isStrategy ? '16px' : '12px'}; height: ${isStrategy ? '16px' : '12px'}; border-radius: 50%; border: 2px solid white; box-shadow: 0 0 4px rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center;">${isStrategy ? '<div style="width: 4px; height: 4px; background: white; border-radius: 50%;"></div>' : ''}</div>`,
    iconSize: isStrategy ? [16, 16] : [12, 12],
    iconAnchor: isStrategy ? [8, 8] : [6, 6],
  });
};

export const LocationMap: React.FC<LocationMapProps> = ({ contacts, strategyPoints = [] }) => {
  const validContacts = contacts.filter(c => c.location && c.location.latitude && c.location.longitude);

  return (
    <div className="w-full h-[500px] bg-slate-50 rounded-3xl border border-slate-200 overflow-hidden relative shadow-inner">
      <div className="absolute top-4 right-4 z-[400] pointer-events-none">
        <div className="bg-white/95 backdrop-blur-md p-3 rounded-2xl shadow-xl border border-slate-100 flex flex-col gap-2 min-w-[140px]">
          <h3 className="text-[10px] font-black text-slate-800 uppercase tracking-[0.15em] border-b border-slate-100 pb-2 mb-1">Legenda</h3>
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[9px] font-black text-slate-600 uppercase tracking-wider">
              <div className="w-2.5 h-2.5 rounded-full bg-orange-500 ring-2 ring-orange-100 shadow-sm"></div> 1º Contato
            </div>
            <div className="flex items-center gap-2 text-[9px] font-black text-slate-600 uppercase tracking-wider">
              <div className="w-2.5 h-2.5 rounded-full bg-blue-500 ring-2 ring-blue-100 shadow-sm"></div> Á Contactar
            </div>
            <div className="flex items-center gap-2 text-[9px] font-black text-slate-600 uppercase tracking-wider">
              <div className="w-2.5 h-2.5 rounded-full bg-red-500 ring-2 ring-red-100 shadow-sm"></div> Recusa
            </div>
            <div className="flex items-center gap-2 text-[9px] font-black text-slate-600 uppercase tracking-wider">
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-emerald-100 shadow-sm"></div> Estratégia
            </div>
          </div>
        </div>
      </div>

      <MapContainer 
        center={[-3.7319, -38.5267]} // Default to Fortaleza if no data
        zoom={13} 
        style={{ height: '100%', width: '100%' }}
        scrollWheelZoom={true}
        zoomControl={false} // We'll add our own or just hide it for cleaner look
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapUpdater contacts={validContacts} strategyPoints={strategyPoints} />
        <UserLocationButton />
        
        {/* Strategy Points */}
        {strategyPoints.map((point) => (
          <Marker 
            key={`strategy-${point.id}`} 
            position={[point.latitude, point.longitude]}
            icon={getMarkerIcon(undefined, true, point.status)}
          >
            <Popup className="custom-popup">
              <div className="p-2 min-w-[200px]">
                <div className="flex items-center justify-between mb-3 gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 bg-orange-500 rounded-xl flex items-center justify-center shadow-lg shadow-orange-100">
                      <Target className="w-4 h-4 text-white" />
                    </div>
                    <div>
                      <h4 className="font-black text-slate-800 text-[11px] uppercase tracking-tight leading-none">Estratégia</h4>
                      <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">{point.type}</p>
                    </div>
                  </div>
                  <span className={`text-[8px] px-2 py-0.5 rounded-full font-black uppercase tracking-widest ${
                    point.status === 'Realizado' ? 'bg-emerald-100 text-emerald-600' :
                    point.status === 'Cancelado' ? 'bg-slate-100 text-slate-600' :
                    'bg-orange-100 text-orange-600'
                  }`}>
                    {point.status}
                  </span>
                </div>
                
                <h5 className="text-sm font-black text-slate-800 mb-1 leading-tight">{point.label}</h5>
                <div className="flex items-start gap-1.5 mb-3">
                  <Navigation className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                  <p className="text-[10px] font-bold text-slate-500 leading-tight">{point.address}</p>
                </div>
                
                {point.observations && (
                  <div className="mb-4 p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                    <p className="text-[10px] text-slate-600 italic leading-relaxed">{point.observations}</p>
                  </div>
                )}

                <a 
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(point.address)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-center gap-2 py-2 px-4 bg-orange-500 text-white rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-orange-600 transition-all shadow-lg shadow-orange-100 active:scale-95"
                >
                  <Search className="w-3 h-3" /> Abrir no Maps
                </a>
              </div>
            </Popup>
          </Marker>
        ))}

        {/* Contact Markers */}
        {validContacts.map((contact) => (
          <Marker 
            key={`contact-${contact.id}`} 
            position={[contact.location!.latitude, contact.location!.longitude]}
            icon={getMarkerIcon(contact.status)}
          >
            <Popup className="custom-popup">
              <div className="p-2 min-w-[180px]">
                <div className="flex items-center gap-3 mb-3">
                  <div className={cn(
                    "w-10 h-10 rounded-2xl flex items-center justify-center shadow-lg",
                    contact.status === 'Primeiro Contato' ? 'bg-orange-500 shadow-orange-100' :
                    contact.status === 'Á Contactar' ? 'bg-blue-500 shadow-blue-100' :
                    'bg-red-500 shadow-red-100'
                  )}>
                    <MapPin className="w-5 h-5 text-white" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-black text-slate-800 text-sm truncate leading-tight">{contact.name}</h4>
                    <span className={`text-[8px] px-2 py-0.5 rounded-full font-black uppercase tracking-widest mt-1 inline-block ${
                      contact.status === 'Primeiro Contato' ? 'bg-orange-100 text-orange-600' :
                      contact.status === 'Á Contactar' ? 'bg-blue-100 text-blue-600' :
                      'bg-red-100 text-red-600'
                    }`}>
                      {contact.status || 'Sem status'}
                    </span>
                  </div>
                </div>

                <div className="space-y-2 mb-4">
                  {contact.phone && (
                    <div className="flex items-center gap-2 text-[10px] font-bold text-slate-600">
                      <div className="w-5 h-5 bg-emerald-50 rounded-lg flex items-center justify-center shrink-0">
                        <Navigation className="w-3 h-3 text-emerald-500" />
                      </div>
                      <a 
                        href={`https://wa.me/${contact.phone.replace(/\D/g, '').length <= 11 ? '55' + contact.phone.replace(/\D/g, '') : contact.phone.replace(/\D/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-emerald-600 transition-colors"
                      >
                        {contact.phone}
                      </a>
                    </div>
                  )}
                  {contact.address && (
                    <div className="flex items-start gap-2 text-[10px] font-bold text-slate-500">
                      <div className="w-5 h-5 bg-slate-50 rounded-lg flex items-center justify-center shrink-0 mt-0.5">
                        <MapPin className="w-3 h-3 text-slate-400" />
                      </div>
                      <p className="leading-tight">{contact.address}</p>
                    </div>
                  )}
                </div>

                <a 
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(contact.address || '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-center gap-2 py-2 px-4 bg-slate-800 text-white rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-900 transition-all shadow-lg shadow-slate-200 active:scale-95"
                >
                  <Search className="w-3 h-3" /> Rota no Maps
                </a>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
};
