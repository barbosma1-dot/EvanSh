import { ThemeToggle, GoogleLogin, Modal, ModalActions } from './kit';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { User } from '@supabase/supabase-js';
import { supabase, auth, db as supabaseDb } from './supabase';
import { subscribeToPush, unsubscribeFromPush, showDeviceNotification } from './lib/push';
import { readSsoFromUrl } from './lib/ssoUrl';
import { canAssignRole, normalizeRole, ROLE_LABEL, ROLE_SHORT, AREA_LABEL, type Role, type Area } from './lib/roles';
import { FUNCOES, funcaoPorNome } from './lib/funcoes';
import { 
  MapPin, 
  Map as MapIcon,
  Phone, 
  Instagram, 
  UserPlus, 
  LogOut, 
  LogIn, 
  Trash2, 
  ExternalLink,
  Navigation,
  Search,
  Plus,
  X,
  FileSpreadsheet,
  User as UserIcon,
  Church,
  Calendar,
  ChevronRight,
  ChevronLeft,
  Shield,
  AlertTriangle,
  Users,
  Settings,
  Target,
  Briefcase,
  Pencil,
  Check,
  Clock,
  Share2,
  Copy,
  CalendarPlus,
  Bell,
  Camera,
  ChevronDown,
  Filter
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Toaster, toast } from 'sonner';
import { format, startOfDay, subDays } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from './lib/utils';
import { 
  ResponsiveContainer, 
  PieChart, 
  Pie, 
  Cell, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip as RechartsTooltip, 
  Legend 
} from 'recharts';
import { LocationMap } from './components/LocationMap';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

    // Error handling spec for Firestore operations
function handleSupabaseError(error: any, operationType: OperationType, path: string | null) {
  const errMessage = error?.message || String(error);
  
  // Custom message for "No API key" which is common in unconfigured environments
  if (errMessage.includes('No API key found')) {
    toast.error("Configuração Inválida: Verifique suas chaves do Supabase ou use o Modo Demonstração.");
    return;
  }

  const errInfo = {
    error: errMessage,
    operationType,
    path
  };
  console.error('Supabase Error: ', JSON.stringify(errInfo));
  toast.error(`Erro: ${errMessage}`);
}

function safeFormat(date: any, formatString: string, options?: any) {
  try {
    if (!date) return 'N/A';
    const d = new Date(date);
    if (isNaN(d.getTime())) return 'N/A';
    return format(d, formatString, options);
  } catch (e) {
    return 'N/A';
  }
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean, error: any }> {
  props: { children: React.ReactNode };
  state: { hasError: boolean, error: any };
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.props = props;
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      let message = "Ocorreu um erro inesperado.";
      try {
        if (this.state.error && this.state.error.message && typeof this.state.error.message === 'string') {
          if (this.state.error.message.trim().startsWith('{')) {
            const errData = JSON.parse(this.state.error.message);
            if (errData && errData.error && errData.error.includes("permission-denied")) {
              message = "Você não tem permissão para acessar estes dados. Por favor, verifique seu cargo ou missão.";
            } else if (errData && errData.error) {
              message = errData.error;
            }
          } else {
            message = this.state.error.message;
          }
        } else if (this.state.error) {
          message = String(this.state.error.message || this.state.error);
        }
      } catch (e) {
        message = String(this.state.error?.message || this.state.error || "Erro fatal");
      }
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-center">
          <div className="max-w-md w-full bg-white p-8 rounded-3xl shadow-xl border border-slate-100">
            <div className="w-20 h-20 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-6">
              <Shield className="w-10 h-10 text-red-500" />
            </div>
            <h2 className="text-2xl font-bold text-slate-800 mb-4">Ops! Algo deu errado</h2>
            <p className="text-slate-600 mb-8 leading-relaxed">{message}</p>
            <button 
              onClick={() => window.location.reload()} 
              className="w-full bg-orange-500 text-white font-bold py-4 rounded-xl shadow-lg hover:bg-orange-600 transition-all"
            >
              Recarregar Aplicativo
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

interface Contact {
  id: string;
  name: string;
  phone?: string;
  instagram?: string;
  address?: string;
  details?: string;
  location?: {
    latitude: number;
    longitude: number;
  };
  created_at: string;
  created_by: string;
  mission_id: string;
  status?: string;
  evangelized_at?: string;
}

interface UserProfile {
  id?: string;
  email?: string;
  display_name?: string;
  ministry?: string;
  phone?: string;
  photo_url?: string;
  role?: Role;
  funcao?: string | null;
  area?: Area | null;
  mission_id?: string;
  regional_id?: string;
}

interface Regional {
  id: string;
  name: string;
  created_at: string;
  created_by: string;
}

interface Mission {
  id: string;
  name: string;
  description?: string;
  strategy?: string;
  strategy_points?: StrategyPoint[];
  instagram_url?: string;
  created_at: string;
  created_by: string;
  regional_id?: string;
}

interface Notification {
  id: string;
  user_id: string;
  title: string;
  body: string;
  read: boolean;
  created_at: string;
  action_id?: string;
  mission_id?: string;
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
  date: string;
  end_date?: string;
  start_time: string;
  end_time: string;
  recurrence: 'Nenhuma' | 'Semanal' | 'Quinzenal' | 'Mensal' | 'Bimestral' | 'Semestral';
  assigned_user_ids: string[];
  attendance?: Record<string, 'presente' | 'ausente'>;
  created_by: string;
}

interface Ministry {
  id: string;
  name: string;
  created_at: string;
  created_by: string;
}

const getGoogleData = (u: any) => {
  const gid = u?.identities?.find((i: any) => i.provider === 'google');
  const meta = u?.user_metadata || {};
  const idData = gid?.identity_data || {};
  return {
    hasGoogle: !!gid || u?.app_metadata?.provider === 'google',
    name: String(meta.full_name || meta.name || idData.full_name || idData.name || '').trim(),
    photo: String(meta.avatar_url || meta.picture || idData.avatar_url || idData.picture || '').trim(),
  };
};

const isPlaceholderName = (name?: string | null, email?: string | null): boolean => {
  const n = String(name || '').trim().toLowerCase();
  return !n || n === 'nome' || n === 'usuário' || n === 'usuario' || n === 'novo usuário' || n === String(email || '').split('@')[0].toLowerCase();
};

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const isDemoMode = false; // Demo mode is officially removed
  const [loading, setLoading] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [regionals, setRegionals] = useState<Regional[]>([]);
  const [ministries, setMinistries] = useState<Ministry[]>([]);
  const [allUsers, setAllUsers] = useState<(UserProfile & { id: string })[]>([]);
  const [missionStats, setMissionStats] = useState<Record<string, number>>({});
  
  // Immediatly determine configuration status at first render
  const [isConfigured, setIsConfigured] = useState(() => {
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
    
    const hasUrl = url && typeof url === 'string' && url.length > 5 && url.includes('supabase.co');
    const hasKey = key && typeof key === 'string' && key.length > 20;
    
    console.log("EvanSh: Config Check - URL:", hasUrl ? "OK" : "MISSING", "Key:", hasKey ? "OK" : "MISSING");
    
    return hasUrl && hasKey;
  });
  
  const [activeTab, setActiveTab] = useState<'evangelizados' | 'missoes' | 'admin' | 'mapa' | 'perfil' | 'adicionar-evangelizado' | 'notificacoes' | 'criar-missao'>('evangelizados');
  const [selectedMissionIdForMap, setSelectedMissionIdForMap] = useState<string>('');
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [strategyText, setStrategyText] = useState('');
  const [strategyPoints, setStrategyPoints] = useState<StrategyPoint[]>([]);
  const [newPointAddress, setNewPointAddress] = useState('');
  const [newPointLabel, setNewPointLabel] = useState('');
  const [newPointStatus, setNewPointStatus] = useState<'A realizar' | 'Realizado' | 'Cancelado'>('A realizar');
  const [newPointType, setNewPointType] = useState<'Rotineira' | 'Especial'>('Especial');
  const [newPointDate, setNewPointDate] = useState('');
  const [newPointEndDate, setNewPointEndDate] = useState('');
  const [newPointStartTime, setNewPointStartTime] = useState('');
  const [newPointEndTime, setNewPointEndTime] = useState('');
  const [newPointRecurrence, setNewPointRecurrence] = useState<'Nenhuma' | 'Semanal' | 'Quinzenal' | 'Mensal' | 'Bimestral' | 'Semestral'>('Nenhuma');
  const [newPointAssignedUsers, setNewPointAssignedUsers] = useState<string[]>([]);
  const [userSearchTerm, setUserSearchTerm] = useState('');
  const [newPointObservations, setNewPointObservations] = useState('');
  const [editingPointIndex, setEditingPointIndex] = useState<number | null>(null);
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [isSavingStrategy, setIsSavingStrategy] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>(
    typeof window !== 'undefined' && 'Notification' in window ? window.Notification.permission : 'default'
  );
  const [newMissionInstagramUrl, setNewMissionInstagramUrl] = useState('');
  const [showAttendanceModal, setShowAttendanceModal] = useState(false);
  const [attendanceAction, setAttendanceAction] = useState<{ mission_id: string, action_id: string } | null>(null);
  const [editingContactId, setEditingContactId] = useState<string | null>(null);
  const [editingMissionId, setEditingMissionId] = useState<string | null>(null);
  const [contactToDelete, setContactToDelete] = useState<string | null>(null);
  
  const [searchTerm, setSearchTerm] = useState('');
  const [missionSearchTerm, setMissionSearchTerm] = useState('');
  const [adminSearchTerm, setAdminSearchTerm] = useState('');
  const [strategySearchTerm, setStrategySearchTerm] = useState('');
  const [missionMapSearchTerm, setMissionMapSearchTerm] = useState('');
  const [selectedMissionId, setSelectedMissionId] = useState<string>('');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [profileName, setProfileName] = useState('');
  const [profileMinistry, setProfileMinistry] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileMissionId, setProfileMissionId] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const contactColumnMode = useRef<'detect' | 'details' | 'observation'>('detect');

  // Mission Form state
  const [missionName, setMissionName] = useState('');
  const [missionDesc, setMissionDesc] = useState('');
  const [missionRegionalId, setMissionRegionalId] = useState('');
  const [submittingMission, setSubmittingMission] = useState(false);
  const [missionError, setMissionError] = useState<string | null>(null);

  // Ministry Management state
  const [newMinistryName, setNewMinistryName] = useState('');
  const [submittingMinistry, setSubmittingMinistry] = useState(false);

  // Regional Management state
  const [newRegionalName, setNewRegionalName] = useState('');
  const [submittingRegional, setSubmittingRegional] = useState(false);
  const [editingRegionalId, setEditingRegionalId] = useState<string | null>(null);

  // User Management Admin state
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editUserRole, setEditUserRole] = useState<Role>('user');
  const [editUserFuncao, setEditUserFuncao] = useState<string>('');
  const [editUserMissionId, setEditUserMissionId] = useState('');
  const [editUserRegionalId, setEditUserRegionalId] = useState('');
  const [isUpdatingUser, setIsUpdatingUser] = useState(false);

  // Contact Form state
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [instagram, setInstagram] = useState('');
  const [address, setAddress] = useState('');
  const [details, setDetails] = useState('');
  const [status, setStatus] = useState('Primeiro Contato');
  const [evangelizedAt, setEvangelizedAt] = useState(safeFormat(new Date(), 'yyyy-MM-dd'));
  const [location, setLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [gettingLocation, setGettingLocation] = useState(false);
  const [submittingContact, setSubmittingContact] = useState(false);
  const [duplicateError, setDuplicateError] = useState<string | null>(null);

  // Cache loading and Demo Data initialization
  useEffect(() => {
    const cachedContacts = localStorage.getItem('contacts');
    const cachedMissions = localStorage.getItem('missions');
    const cachedStats = localStorage.getItem('missionStats');
    const cachedProfile = localStorage.getItem('userProfile');
    const cachedUsers = localStorage.getItem('allUsers');
    
    try {
      if (cachedContacts) setContacts(JSON.parse(cachedContacts));
    } catch (e) {
      console.error("Error parsing cached contacts:", e);
    }
    try {
      if (cachedMissions) setMissions(JSON.parse(cachedMissions));
    } catch (e) {
      console.error("Error parsing cached missions:", e);
    }
    try {
      if (cachedStats) setMissionStats(JSON.parse(cachedStats));
    } catch (e) {
      console.error("Error parsing cached stats:", e);
    }
    try {
      if (cachedProfile) {
        const profile = JSON.parse(cachedProfile);
        setUserProfile(profile);
        setProfileName(profile.display_name || '');
        setProfileMinistry(profile.ministry || '');
        setProfilePhone(profile.phone || '');
        setProfileMissionId(profile.mission_id || '');
      }
    } catch (e) {
      console.error("Error parsing cached profile:", e);
    }
    try {
      if (cachedUsers) setAllUsers(JSON.parse(cachedUsers));
    } catch (e) {
      console.error("Error parsing cached users:", e);
    }

    // Sample data for demo if nothing is cached
    if (!cachedMissions && !cachedProfile) {
      const sampleMissionId = 'demo-mission-1';
      const sampleMissions: Mission[] = [{
        id: sampleMissionId,
        name: 'Missão Central',
        created_at: new Date().toISOString(),
        created_by: 'system',
        strategy_points: [
          {
            id: 'point-1',
            label: 'Praça da Matriz',
            address: 'Centro, Pacajus - CE',
            latitude: -4.172,
            longitude: -38.461,
            status: 'A realizar',
            type: 'Rotineira',
            date: safeFormat(new Date(), 'yyyy-MM-dd'),
            start_time: '19:00',
            end_time: '21:00',
            recurrence: 'Semanal',
            assigned_user_ids: ['demo-user-1'],
            created_by: 'system'
          }
        ]
      }];
      
      const sampleUsers: (UserProfile & { id: string })[] = [{
        id: 'demo-user-1',
        display_name: 'Missionário Exemplo',
        email: 'missionario@exemplo.com',
        role: 'mission_coordinator',
        mission_id: sampleMissionId
      }];

      setMissions(sampleMissions);
      setAllUsers(sampleUsers);
      setMissionStats({ [sampleMissionId]: 5 });
    }
  }, []);

  // Persistence to localStorage
  useEffect(() => { localStorage.setItem('contacts', JSON.stringify(contacts)); }, [contacts]);
  useEffect(() => { localStorage.setItem('missions', JSON.stringify(missions)); }, [missions]);
  useEffect(() => { localStorage.setItem('missionStats', JSON.stringify(missionStats)); }, [missionStats]);
  useEffect(() => { if (userProfile) localStorage.setItem('userProfile', JSON.stringify(userProfile)); }, [userProfile]);
  useEffect(() => { localStorage.setItem('allUsers', JSON.stringify(allUsers)); }, [allUsers]);

  useEffect(() => {
    // Final check for Supabase configuration
    if (!isConfigured) {
      console.warn("EvanSh: Supabase not configured based on environment variables.");
      setLoading(false);
      return;
    }

    // Supabase Auth Listener
    const initializeAuth = async () => {
      console.log("EvanSh: Initializing auth process...");
      // Safety timeout - absolute limit for initialization
      const timeoutId = setTimeout(() => {
        setLoading(false);
        console.warn("EvanSh: Auth initialization safety timeout triggered after 10s");
      }, 10000); 

      try {
        // SSO do Portal Shalom: tokens lidos SÓ do fragmento (#). Token na query string (?)
        // é ignorado e removido da URL (o fragmento não vai a servidor, logs nem Referer).
        try {
          const sso = readSsoFromUrl(window.location.href);
          if (sso.cleanHref) {
            window.history.replaceState(window.history.state, document.title, sso.cleanHref);
          }
          if (sso.ignoredQueryTokens) {
            console.warn("EvanSh: token na query string ignorado e removido da URL.");
          }
          if (sso.access_token && sso.refresh_token) {
            const { data: ssoData, error: ssoError } = await supabase.auth.setSession({
              access_token: sso.access_token,
              refresh_token: sso.refresh_token
            });
            if (ssoError) {
              console.error("EvanSh: SSO auth.setSession failed:", ssoError.message);
              toast.error("SSO falhou: " + ssoError.message);
            } else {
              console.log("EvanSh: SSO ativo para", ssoData?.session?.user?.email);
              toast.success("Autenticado via Portal Shalom!");
            }
          }
        } catch (urlParseError) {
          console.error("EvanSh: URL parsing/SSO extraction failed:", urlParseError);
        }

        console.log("EvanSh: Requesting session from Supabase...");
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        
        if (sessionError) {
          console.error("EvanSh: Auth Session Error:", sessionError.message);
          // If there's a problem with the API key, consider it unconfigured
          if (sessionError.message.includes('API key') || sessionError.message.includes('fetch')) {
            setIsConfigured(false);
          }
          clearTimeout(timeoutId);
          setLoading(false);
          return null;
        }

        clearTimeout(timeoutId);
        setUser(session?.user || null);
        console.log("EvanSh: Auth State ->", session?.user ? "Logged In (" + session.user.email + ")" : "Guest User");

        if (session?.user) {
          await fetchProfile(session.user);
        } else {
          setLoading(false);
        }

        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
          setUser(session?.user || null);
          if (session?.user) {
            fetchProfile(session.user);
          } else {
            setUserProfile(null);
            setLoading(false);
          }
        });

        return subscription;
      } catch (err) {
        console.error("EvanSh: Critical Auth Init Error:", err);
        clearTimeout(timeoutId);
        setLoading(false);
        return null;
      }
    };

    let sub: any = null;
    initializeAuth().then(s => {
      sub = s;
    });

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setUserLocation({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude
          });
        },
        (error) => console.error("Error getting location:", error)
      );
    }

    return () => {
      if (sub && typeof sub.unsubscribe === 'function') sub.unsubscribe();
    };
  }, []);

  const fetchProfile = async (currentUser: any) => {
    const profileTimeout = setTimeout(() => {
      setLoading(false);
      console.warn("Profile fetch timed out");
    }, 4000);

    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', currentUser.id)
        .maybeSingle();

      if (error && error.code !== 'PGRST116') {
        console.error("Error fetching profile:", error);
      }
      
      if (!data) {
        const initialProfile = {
          id: currentUser.id,
          email: currentUser.email,
          display_name: getGoogleData(currentUser).name || currentUser.user_metadata?.full_name || currentUser.email?.split('@')[0],
          photo_url: getGoogleData(currentUser).photo || currentUser.user_metadata?.avatar_url || ''
          // role NÃO é enviado: o trigger do banco define (member, ou admin se o e-mail estiver em evansh_admins)
        };
        const { data: newProfile, error: insertError } = await supabase
          .from('users')
          .insert([initialProfile])
          .select()
          .single();
        
        if (!insertError) {
          setUserProfile(newProfile);
        }
      } else if (data) {
        const finalData = { ...data };
        // Login Google: preenche SOMENTE o que estiver vazio (nunca sobrescreve nome/foto já definidos)
        try {
          const g = getGoogleData(currentUser);
          if (g.hasGoogle) {
            const patch: Record<string, string> = {};
            if (g.photo && !String(finalData.photo_url || '').trim()) patch.photo_url = g.photo;
            if (g.name && isPlaceholderName(finalData.display_name, finalData.email || currentUser.email)) patch.display_name = g.name;
            if (Object.keys(patch).length) {
              const { error: gErr } = await supabase.from('users').update(patch).eq('id', currentUser.id);
              if (!gErr) Object.assign(finalData, patch);
            }
          }
        } catch (e) {
          console.error('Não foi possível preencher o perfil com os dados do Google:', e);
        }
        setUserProfile(finalData);
        setProfileName(finalData.display_name || '');
        setProfileMinistry(finalData.ministry || '');
        setProfilePhone(finalData.phone || '');
        setProfileMissionId(finalData.mission_id || '');
        if (finalData.mission_id) setSelectedMissionId(finalData.mission_id);
      }
    } catch (error) {
      console.error('Error fetching profile:', error);
    } finally {
      clearTimeout(profileTimeout);
      setLoading(false);
    }
  };

  // Real-time Profile Listener
  useEffect(() => {
    if (!user) return;

    const channel = supabase
      .channel(`profile-${user.id}`)
      .on('postgres_changes', { 
        event: 'UPDATE', 
        schema: 'public', 
        table: 'users',
        filter: `id=eq.${user.id}`
      }, (payload) => {
        setUserProfile(payload.new);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user]);

  const isAdmin = userProfile?.role === 'admin';
  // Níveis iguais ao PO: regional_coordinator, mission_coordinator, sector_coordinator, user.
  const isCoordinator = userProfile?.role === 'regional_coordinator'; // escopo: regional
  const isLeader = userProfile?.role === 'mission_coordinator';      // escopo: missão (gerencia)
  const isSectorCoordinator = userProfile?.role === 'sector_coordinator'; // escopo: missão (edita o que criou)
  const isMember = userProfile?.role === 'user' || isSectorCoordinator;

  // Helper to check if a user belongs to coordinator's regional
  const isSubordinate = (profile: UserProfile | null) => {
    if (isAdmin) return true;
    if (isCoordinator && profile?.regional_id === userProfile?.regional_id) return true;
    return false;
  };

  useEffect(() => {
    if (userProfile?.mission_id && !selectedMissionIdForMap) {
      setSelectedMissionIdForMap(userProfile.mission_id);
    }
  }, [userProfile, selectedMissionIdForMap]);

  useEffect(() => {
    if (activeTab === 'mapa' && selectedMissionIdForMap) {
      const mission = missions.find(m => m.id === selectedMissionIdForMap);
      setStrategyText(mission?.strategy || '');
      setStrategyPoints(mission?.strategy_points || []);
    }
  }, [activeTab, selectedMissionIdForMap, missions]);

  const handleGeocode = async (addr: string, callback: (loc: { latitude: number; longitude: number } | null) => void) => {
    if (!addr.trim()) return;
    setIsGeocoding(true);
    try {
      let url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(addr)}&limit=1`;
      if (userLocation) {
        url += `&lat=${userLocation.latitude}&lon=${userLocation.longitude}`;
      }
      const response = await fetch(url);
      const data = await response.json();
      if (data && data.length > 0) {
        const { lat, lon } = data[0];
        callback({ latitude: parseFloat(lat), longitude: parseFloat(lon) });
      } else {
        toast.error("Endereço não encontrado. Por favor, tente ser mais específico.");
      }
    } catch (error) {
      console.error("Geocoding error:", error);
      toast.error("Erro ao buscar localização. Verifique sua conexão.");
    } finally {
      setIsGeocoding(false);
    }
  };

  const handleUpdateStrategyPointStatus = async (index: number, newStatus: 'A realizar' | 'Realizado' | 'Cancelado') => {
    const point = strategyPoints[index];
    if (!isAdmin && !isCoordinator && !isLeader && point.created_by !== user?.id) {
      toast.error("Você não tem permissão para alterar o status desta ação.");
      return;
    }
    
    const updated = [...strategyPoints];
    updated[index] = { ...updated[index], status: newStatus };
    setStrategyPoints(updated);
    
    if (selectedMissionIdForMap && !selectedMissionIdForMap.toString().startsWith('demo-')) {
      try {
        const { error } = await supabase
          .from('missions')
          .update({ strategy_points: updated })
          .eq('id', selectedMissionIdForMap);
        if (error) throw error;
        toast.success(`Status atualizado para ${newStatus}`);
      } catch (error) {
        handleSupabaseError(error, OperationType.UPDATE, `missions/${selectedMissionIdForMap}`);
      }
    } else if (selectedMissionIdForMap) {
      toast.success(`Status atualizado localmente para ${newStatus}`);
    }
  };

  const handleAddStrategyPoint = async () => {
    if (!newPointAddress.trim() || !newPointLabel.trim() || !newPointDate || !newPointStartTime || !newPointEndTime) {
      toast.error("Preencha todos os campos obrigatórios (endereço, rótulo, data e horários).");
      return;
    }

    handleGeocode(newPointAddress, async (loc) => {
      if (loc) {
        const newPoint: StrategyPoint = {
          id: editingPointIndex !== null ? strategyPoints[editingPointIndex].id : Math.random().toString(36).substr(2, 9),
          address: newPointAddress,
          label: newPointLabel,
          latitude: loc.latitude,
          longitude: loc.longitude,
          status: newPointStatus,
          observations: newPointObservations,
          type: newPointType,
          date: newPointDate,
          end_date: newPointEndDate || undefined,
          start_time: newPointStartTime,
          end_time: newPointEndTime,
          recurrence: newPointRecurrence,
          assigned_user_ids: newPointAssignedUsers,
          attendance: editingPointIndex !== null ? strategyPoints[editingPointIndex].attendance : {},
          created_by: editingPointIndex !== null ? strategyPoints[editingPointIndex].created_by : user!.id
        };
        
        let updated: StrategyPoint[];
        if (editingPointIndex !== null) {
          updated = [...strategyPoints];
          updated[editingPointIndex] = newPoint;
          setStrategyPoints(updated);
          setEditingPointIndex(null);
        } else {
          updated = [...strategyPoints, newPoint];
          setStrategyPoints(updated);
        }
        
        if (selectedMissionIdForMap && !selectedMissionIdForMap.toString().startsWith('demo-')) {
          try {
            const { error } = await supabase
              .from('missions')
              .update({ strategy_points: updated })
              .eq('id', selectedMissionIdForMap);
            if (error) throw error;
            toast.success(editingPointIndex !== null ? "Ação atualizada!" : "Ação adicionada à estratégia!");
          } catch (error) {
            handleSupabaseError(error, OperationType.UPDATE, `missions/${selectedMissionIdForMap}`);
          }
        } else if (selectedMissionIdForMap) {
          toast.success(editingPointIndex !== null ? "Ação atualizada localmente" : "Ação adicionada localmente");
        }
        
        handleCancelEditPoint();
      }
    });
  };

  const handleEditStrategyPoint = (index: number) => {
    const point = strategyPoints[index];
    setNewPointLabel(point.label);
    setNewPointAddress(point.address);
    setNewPointStatus(point.status);
    setNewPointType(point.type || 'Especial');
    setNewPointObservations(point.observations || '');
    setNewPointDate(point.date || '');
    setNewPointEndDate(point.end_date || '');
    setNewPointStartTime(point.start_time || '');
    setNewPointEndTime(point.end_time || '');
    setNewPointRecurrence(point.recurrence || 'Nenhuma');
    setNewPointAssignedUsers(point.assigned_user_ids || []);
    setEditingPointIndex(index);
  };

  const handleCancelEditPoint = () => {
    setEditingPointIndex(null);
    setNewPointLabel('');
    setNewPointAddress('');
    setNewPointStatus('A realizar');
    setNewPointType('Especial');
    setNewPointObservations('');
    setNewPointDate('');
    setNewPointEndDate('');
    setNewPointStartTime('');
    setNewPointEndTime('');
    setNewPointRecurrence('Nenhuma');
    setNewPointAssignedUsers([]);
  };

  const handleMarkAttendance = async (status: 'presente' | 'ausente') => {
    if (!user || !attendanceAction) return;
    const { mission_id, action_id } = attendanceAction;
    
    if (isDemoMode) {
      const updatedMissions = missions.map(m => {
        if (m.id === mission_id) {
          const updatedPoints = (m.strategy_points || []).map((p: StrategyPoint) => {
            if (p.id === action_id) {
              return { ...p, attendance: { ...(p.attendance || {}), [user.id]: status } };
            }
            return p;
          });
          return { ...m, strategy_points: updatedPoints };
        }
        return m;
      });
      setMissions(updatedMissions);
      toast.success(`Presença marcada localmente como ${status}!`);
      setShowAttendanceModal(false);
      setAttendanceAction(null);
      return;
    }

    try {
      const { data: mission, error: fetchError } = await supabase
        .from('missions')
        .select('id, name, strategy_points')
        .eq('id', mission_id)
        .single();
      
      if (fetchError) throw fetchError;
      if (mission) {
        const updatedPoints = (mission.strategy_points || []).map((p: any) => {
          if (p.id === action_id) {
            return {
              ...p,
              attendance: {
                ...(p.attendance || {}),
                [user.id]: status
              }
            };
          }
          return p;
        });
        
        const { error: updateError } = await supabase
          .from('missions')
          .update({ strategy_points: updatedPoints })
          .eq('id', mission_id);
        
        if (updateError) throw updateError;
        toast.success(`Sua presença foi marcada como ${status}!`);
        setShowAttendanceModal(false);
        setAttendanceAction(null);
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    } catch (error) {
      handleSupabaseError(error, OperationType.UPDATE, `missions/${mission_id}`);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const action_id = params.get('actionId');
    const mission_id = params.get('missionId');
    if (action_id && mission_id) {
      setAttendanceAction({ mission_id, action_id });
      setShowAttendanceModal(true);
    }
  }, []);

  const generateGoogleCalendarLink = (point: StrategyPoint) => {
    const formatDate = (date: string, time: string) => {
      return date.replace(/-/g, '') + 'T' + time.replace(/:/g, '') + '00Z';
    };
    const start = formatDate(point.date, point.start_time);
    const end = formatDate(point.date, point.end_time);
    const details = `${point.observations || ''}\n\nRecorrência: ${point.recurrence}`;
    
    let recurrenceRule = '';
    if (point.recurrence !== 'Nenhuma') {
      const freqMap: Record<string, string> = {
        'Semanal': 'WEEKLY',
        'Quinzenal': 'WEEKLY;INTERVAL=2',
        'Mensal': 'MONTHLY',
        'Bimestral': 'MONTHLY;INTERVAL=2',
        'Semestral': 'MONTHLY;INTERVAL=6'
      };
      recurrenceRule = `&recur=RRULE:FREQ=${freqMap[point.recurrence]}`;
      if (point.end_date) {
        const until = point.end_date.replace(/-/g, '') + 'T235959Z';
        recurrenceRule += `;UNTIL=${until}`;
      }
    }

    return `https://www.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(point.label)}&dates=${start}/${end}&details=${encodeURIComponent(details)}&location=${encodeURIComponent(point.address)}${recurrenceRule}`;
  };

  const AttendanceModal = () => {
    if (!showAttendanceModal || !attendanceAction) return null;
    const mission = missions.find(m => m.id === attendanceAction.mission_id);
    const action = mission?.strategy_points?.find((p: any) => p.id === attendanceAction.action_id);
    if (!action) return null;

    return (
      <Modal
        open
        onClose={() => { setShowAttendanceModal(false); setAttendanceAction(null); }}
        title="Confirmar Presença"
        footer={<ModalActions onCancel={() => handleMarkAttendance('ausente')} cancelLabel="Não poderei ir" onConfirm={() => handleMarkAttendance('presente')} confirmLabel="Vou estar presente" />}
      >
            <p className="text-sm text-slate-500 font-medium mb-4 -mt-1">{mission?.name}</p>
            <div className="bg-orange-50 p-6 rounded-2xl border border-orange-100">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center shadow-sm">
                  <Target className="w-5 h-5 text-orange-500" />
                </div>
                <div>
                  <p className="text-xs font-bold text-orange-600 uppercase tracking-wider">Ação de Evangelização</p>
                  <p className="text-lg font-bold text-slate-800">{action.label}</p>
                </div>
              </div>
              
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-slate-600">
                  <Calendar className="w-4 h-4 text-orange-400" />
                  <p className="text-sm font-medium">{safeFormat(new Date(action.date + 'T12:00:00'), "dd 'de' MMMM", { locale: ptBR })}</p>
                </div>
                <div className="flex items-center gap-2 text-slate-600">
                  <Clock className="w-4 h-4 text-orange-400" />
                  <p className="text-sm font-medium">{action.start_time} - {action.end_time}</p>
                </div>
                <div className="flex items-center gap-2 text-slate-600">
                  <MapPin className="w-4 h-4 text-orange-400" />
                  <p className="text-sm font-medium leading-tight">{action.address}</p>
                </div>
              </div>
            </div>
      </Modal>
    );
  };

  const toggleAssignedUser = (userId: string) => {
    setNewPointAssignedUsers(prev => 
      prev.includes(userId) ? prev.filter(id => id !== userId) : [...prev, userId]
    );
  };

  const handleRemoveStrategyPoint = async (index: number) => {
    const updated = strategyPoints.filter((_, i) => i !== index);
    setStrategyPoints(updated);
    
    if (isDemoMode) {
      if (selectedMissionIdForMap) {
        setMissions(prev => prev.map(m => m.id === selectedMissionIdForMap ? { ...m, strategy_points: updated } : m));
      }
      toast.success("Ação removida localmente.");
      return;
    }

    if (selectedMissionIdForMap) {
      try {
        const { error } = await supabase
          .from('missions')
          .update({ strategy_points: updated })
          .eq('id', selectedMissionIdForMap);
        if (error) throw error;
        toast.success("Ação removida da estratégia.");
      } catch (error) {
        handleSupabaseError(error, OperationType.UPDATE, `missions/${selectedMissionIdForMap}`);
      }
    }
  };

  const handleSaveStrategy = async () => {
    if (!selectedMissionIdForMap) return;
    if (!isAdmin && !isCoordinator && !isLeader) {
      toast.error("Você não tem permissão para gerenciar estratégias.");
      return;
    }
    
    setIsSavingStrategy(true);
    try {
      const { data: mission, error: fetchError } = await supabase
        .from('missions')
        .select('strategy_points')
        .eq('id', selectedMissionIdForMap)
        .single();
      
      if (fetchError) throw fetchError;
      const oldPoints = mission?.strategy_points || [];
      
      const { error: updateError } = await supabase
        .from('missions')
        .update({ strategy_points: strategyPoints })
        .eq('id', selectedMissionIdForMap);
      
      if (updateError) throw updateError;

      // Create notifications for newly assigned users
      for (const point of strategyPoints) {
        const oldPoint = oldPoints.find((p: any) => p.id === point.id);
        const oldAssigned = oldPoint?.assigned_user_ids || [];
        const newAssigned = point.assigned_user_ids || [];
        
        const newlyAssigned = newAssigned.filter(uid => !oldAssigned.includes(uid));
        
        for (const uid of newlyAssigned) {
          if (uid === user?.id) continue;
          const { error: notifError } = await supabase.from('notifications').insert([{
            user_id: uid,
            title: "Nova Escala de Evangelização",
            body: `Você foi escalado para a ação: ${point.label} em ${point.date}`,
            read: false,
            action_id: point.id,
            mission_id: selectedMissionIdForMap
          }]);
          if (notifError) {
            console.error('Erro ao criar notificação de escala:', notifError);
            toast.error(`Não foi possível avisar um dos escalados: ${notifError.message}`);
          }
        }
      }

      toast.success("Estratégia de Evangelização salva com sucesso!");
    } catch (error) {
      handleSupabaseError(error, OperationType.UPDATE, `missions/${selectedMissionIdForMap}`);
    } finally {
      setIsSavingStrategy(false);
    }
  };

  // Fetch Regionals
  useEffect(() => {
    if (!user || (!isAdmin && !isCoordinator)) return;
    
    const fetchRegionals = async () => {
      try {
        const data = await supabaseDb.getRegionals();
        setRegionals(data || []);
      } catch (error) {
        handleSupabaseError(error, OperationType.GET, 'regionals');
      }
    };

    fetchRegionals();

    const subscription = supabase
      .channel('regionals-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'regionals' }, () => {
        fetchRegionals();
      })
      .subscribe();

    return () => {
      if (subscription) subscription.unsubscribe();
    };
  }, [user, isAdmin, isCoordinator, isLeader]);

  // Fetch Missions
  useEffect(() => {
    if (!user || !userProfile || isDemoMode) return;
    
    const fetchMissions = async () => {
      let query = supabase.from('missions').select('*').order('created_at', { ascending: false });
      
      if (!isAdmin) {
        if (isCoordinator && userProfile.regional_id) {
          query = query.eq('regional_id', userProfile.regional_id);
        } else if (userProfile.mission_id && !userProfile.mission_id.toString().includes('demo')) {
          query = query.eq('id', userProfile.mission_id);
        } else if (userProfile.mission_id && userProfile.mission_id.toString().includes('demo')) {
           // No Supabase query for demo mission ID
           setMissions(missions.filter(m => m.id === userProfile.mission_id));
           return;
        } else {
          // Para novos usuários sem missão definida, mostramos todas as missões
          // para que possam escolher uma no perfil.
        }
      }

      const { data, error } = await query;
      if (error) {
        handleSupabaseError(error, OperationType.GET, 'missions');
      } else {
        setMissions(data || []);
        if (!selectedMissionId && data && data.length > 0) {
          setSelectedMissionId(userProfile?.mission_id || (isAdmin || isCoordinator ? data[0].id : ''));
        }
      }
    };

    fetchMissions();

    const subscription = supabase
      .channel('missions-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'missions' }, () => {
        fetchMissions();
      })
      .subscribe();

    return () => {
      if (subscription) subscription.unsubscribe();
    };
  }, [user, userProfile, isAdmin, isCoordinator, isLeader, selectedMissionId]);

  // Fetch Mission Stats
  useEffect(() => {
    if (!user || !userProfile || isDemoMode) return;

    const fetchStats = async () => {
      const ninetyDaysAgo = subDays(new Date(), 90).toISOString();
      let query = supabase
        .from('contacts')
        .select('mission_id')
        .gte('created_at', ninetyDaysAgo);

      if (!isAdmin) {
        if (isCoordinator && userProfile.regional_id) {
          // For coordinators, we filter missions first then stats? 
          // Better to filter by regional_id if contacts had it, but they don't.
          // We filter by missions that belong to that regional.
          const { data: regionalMissions } = await supabase
            .from('missions')
            .select('id')
            .eq('regional_id', userProfile.regional_id);
          
          if (regionalMissions && regionalMissions.length > 0) {
            // Filtrar apenas UUIDs válidos para evitar erro de sintaxe no Supabase
            const validIds = regionalMissions.filter(m => !m.id.toString().startsWith('demo-')).map(m => m.id);
            if (validIds.length > 0) {
              query = query.in('mission_id', validIds);
            } else {
              setMissionStats({});
              return;
            }
          } else {
            setMissionStats({});
            return;
          }
        } else if (userProfile.mission_id && !userProfile.mission_id.toString().includes('demo')) {
          query = query.eq('mission_id', userProfile.mission_id);
        } else {
          setMissionStats({});
          return;
        }
      }

      const { data, error } = await query;
      if (error) {
        handleSupabaseError(error, OperationType.GET, 'contacts_stats');
      } else {
        const stats: Record<string, number> = {};
        data?.forEach((c: any) => {
          if (c.mission_id) {
            stats[c.mission_id] = (stats[c.mission_id] || 0) + 1;
          }
        });
        setMissionStats(stats);
      }
    };

    fetchStats();
  }, [user, userProfile, isAdmin]);

  // Fetch Contacts
  useEffect(() => {
    if (!user || !userProfile) {
      setContacts([]);
      return;
    }

    const fetchContacts = async () => {
      // Se a missão selecionada for de demonstração ou estiver vazia, não tentamos buscar no Supabase
      if (!selectedMissionId || selectedMissionId.toString().includes('demo')) {
        setContacts([]);
        return;
      }

      if (isAdmin && !selectedMissionId) {
        setContacts([]);
        return;
      }

      let query = supabase
        .from('contacts')
        .select('*')
        .order('created_at', { ascending: false });

      if (isAdmin || (isCoordinator && userProfile.regional_id)) {
        if (isAdmin || isCoordinator) {
          if (selectedMissionId && !selectedMissionId.toString().includes('demo')) {
            query = query.eq('mission_id', selectedMissionId);
          } else if (selectedMissionId && selectedMissionId.toString().includes('demo')) {
            setContacts([]);
            return;
          } else if (isCoordinator) {
             // Need all mission IDs in this regional
             const { data: regionalMissions } = await supabase
              .from('missions')
              .select('id')
              .eq('regional_id', userProfile.regional_id);
            
            if (regionalMissions && regionalMissions.length > 0) {
              const validIds = regionalMissions.filter(m => !m.id.toString().includes('demo')).map(m => m.id);
              if (validIds.length > 0) {
                query = query.in('mission_id', validIds);
              } else {
                setContacts([]);
                return;
              }
            } else {
              setContacts([]);
              return;
            }
          } else {
            setContacts([]);
            return;
          }
        }
      } else if (userProfile.mission_id && !userProfile.mission_id.toString().includes('demo')) {
        query = query.eq('mission_id', userProfile.mission_id);
      } else {
        setContacts([]);
        return;
      }

      const { data, error } = await query;
      if (error) {
        handleSupabaseError(error, OperationType.GET, 'contacts');
      } else {
        if (data && data.length > 0 && contactColumnMode.current === 'detect') {
          const firstRow = data[0];
          if ('observation' in firstRow && !('details' in firstRow)) {
            contactColumnMode.current = 'observation';
          } else if ('details' in firstRow) {
            contactColumnMode.current = 'details';
          }
        }
        
        const mappedData = (data || []).map((row: any) => ({
          ...row,
          details: row.details !== undefined ? row.details : row.observation
        }));
        setContacts(mappedData);
      }
    };

    fetchContacts();

    const subscription = supabase
      .channel('contacts-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'contacts' }, () => {
        fetchContacts();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(subscription);
    };
  }, [user, selectedMissionId, userProfile, isAdmin]);

  // Fetch Users
  useEffect(() => {
    if (!user || (!isAdmin && !isCoordinator && !isLeader)) return;
    
    const fetchUsers = async () => {
      let query = supabase.from('users').select('*');
      
      if (isAdmin) {
        // fetch all
      } else if (isCoordinator && userProfile?.regional_id) {
        query = query.eq('regional_id', userProfile.regional_id);
      } else if (isLeader && userProfile?.mission_id && !userProfile.mission_id.toString().includes('demo')) {
        query = query.eq('mission_id', userProfile.mission_id);
      } else {
        setAllUsers([]);
        return;
      }

      const { data, error } = await query;
      if (error) {
        handleSupabaseError(error, OperationType.GET, 'users');
      } else {
        setAllUsers(data || []);
      }
    };

    fetchUsers();

    const subscription = supabase
      .channel('users-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'users' }, () => {
        fetchUsers();
      })
      .subscribe();

    return () => {
      if (subscription) subscription.unsubscribe();
    };
  }, [user, userProfile, isAdmin, isCoordinator, isLeader]);

  // Fetch Notifications
  useEffect(() => {
    if (!user || isDemoMode) return;
    
    const fetchNotifications = async () => {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(20);

      if (error) {
        handleSupabaseError(error, OperationType.GET, 'notifications');
      } else {
        setNotifications(data || []);
      }
    };

    fetchNotifications();

    const subscription = supabase
      .channel(`notifications-${user.id}`)
      .on('postgres_changes', { 
        event: 'INSERT', 
        schema: 'public', 
        table: 'notifications',
        filter: `user_id=eq.${user.id}`
      }, (payload) => {
        const newNotif = payload.new;
        setNotifications(prev => [newNotif as Notification, ...prev]);
        // Mesmo `tag` do push: o aparelho mostra só uma vez.
        showDeviceNotification(newNotif.title, { body: newNotif.body, tag: newNotif.id });
      })
      .subscribe();

    return () => {
      supabase.removeChannel(subscription);
    };
  }, [user]);

  // Push: lê a permissão (ela pode mudar nas configurações) e inscreve este aparelho quando concedida.
  useEffect(() => {
    if (!('Notification' in window)) return;
    const sync = () => setNotificationPermission(window.Notification.permission);
    sync();
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('focus', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('focus', sync);
    };
  }, []);

  useEffect(() => {
    if (notificationPermission === 'granted' && user?.id && !isDemoMode) {
      subscribeToPush(user.id).catch(e => console.warn('Push:', e));
    }
  }, [notificationPermission, user?.id]);

  // O pedido de permissão só funciona a partir de um toque (o Chrome bloqueia pedidos automáticos).
  const requestNotificationPermission = async () => {
    if (!('Notification' in window)) {
      toast.error('Seu navegador não suporta notificações.');
      return;
    }
    if (window.Notification.permission === 'denied') {
      toast.error('Notificações bloqueadas para este app. No Android: Configurações do Chrome > Configurações do site > Notificações > EvanSh > Permitir. Depois volte aqui.', { duration: 10000 });
      return;
    }
    try {
      const permission = await window.Notification.requestPermission();
      setNotificationPermission(permission);
      if (permission === 'granted') toast.success('Notificações ativadas neste aparelho!');
      else if (permission === 'denied') toast.error('Você bloqueou as notificações.');
    } catch (error) {
      console.error('Erro ao pedir permissão de notificações:', error);
      toast.error('Não foi possível pedir a permissão de notificações.');
    }
  };

  // Fetch Ministries
  useEffect(() => {
    if (!user || isDemoMode) return;
    
    const fetchMinistries = async () => {
      const { data, error } = await supabase
        .from('ministries')
        .select('*')
        .order('name', { ascending: true });
      
      if (error) {
        handleSupabaseError(error, OperationType.GET, 'ministries');
      } else {
        setMinistries(data || []);
      }
    };

    fetchMinistries();
  }, [user]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authEmail || !authPassword) {
      toast.error('Preencha e-mail e senha');
      return;
    }
    
    setIsLoggingIn(true);
    try {
      await auth.signIn(authEmail, authPassword);
      toast.success('Bem-vindo!');
    } catch (error: any) {
      handleSupabaseError(error, OperationType.LIST, 'auth/signin');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authEmail || !authPassword || !authName) {
      toast.error('Preencha todos os campos');
      return;
    }
    
    setIsLoggingIn(true);
    try {
      await auth.signUp(authEmail, authPassword, authName);
      toast.success('Conta criada! Faça login agora.');
      setAuthMode('login');
    } catch (error: any) {
      handleSupabaseError(error, OperationType.CREATE, 'auth/signup');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    setPhotoPreview(null);
    await unsubscribeFromPush();
    await supabase.auth.signOut();
  };

  const handleReadNotification = async (id: string) => {
    try {
      const { error } = await supabase
        .from('notifications')
        .update({ read: true })
        .eq('id', id);
      if (error) throw error;
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
    } catch (error) {
      handleSupabaseError(error, OperationType.UPDATE, `notifications/${id}`);
    }
  };

  const handleUseGoogleProfile = async () => {
    if (!user) return;
    const g = getGoogleData(user);
    const patch: Record<string, string> = {};
    if (g.name) patch.display_name = g.name;
    if (g.photo) patch.photo_url = g.photo;
    if (!Object.keys(patch).length) return;
    try {
      const { error } = await supabase
        .from('users')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', user.id);
      if (error) throw error;
      if (userProfile) setUserProfile({ ...userProfile, ...patch });
      if (g.name) setProfileName(g.name);
      setPhotoPreview(null);
      toast.success("Nome e foto atualizados com os da sua conta Google.");
    } catch (error) {
      handleSupabaseError(error, OperationType.UPDATE, `users/${user.id}`);
    }
  };

  const handleSaveProfile = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!user) return;
    if (!profileName.trim()) {
      toast.error("Por favor, preencha seu nome.");
      return;
    }
    setSavingProfile(true);
    try {
      const updates = {
        display_name: profileName.trim(),
        ministry: profileMinistry,
        phone: profilePhone,
        mission_id: profileMissionId,
        updated_at: new Date().toISOString()
      };
      
      const { error } = await supabase
        .from('users')
        .update(updates)
        .eq('id', user.id);
      
      if (error) throw error;
      toast.success("Perfil atualizado com sucesso!");
    } catch (error) {
      handleSupabaseError(error, OperationType.UPDATE, `users/${user.id}`);
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    if (!file.type.startsWith('image/')) {
      toast.error("Por favor, selecione uma imagem válida.");
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    setPhotoPreview(previewUrl);
    
    if (userProfile) {
      setUserProfile({
        ...userProfile,
        photo_url: previewUrl
      });
    }

    const processAndUpload = async () => {
      try {
        const fileExt = file.name.split('.').pop();
        const fileName = `${user.id}-${Math.random()}.${fileExt}`;
        const filePath = `profile_pictures/${fileName}`;

        const { error: uploadError } = await supabase.storage
          .from('avatars')
          .upload(filePath, file);

        if (uploadError) throw uploadError;

        const { data: { publicUrl } } = supabase.storage
          .from('avatars')
          .getPublicUrl(filePath);

        const { error: updateError } = await supabase
          .from('users')
          .update({
            photo_url: publicUrl,
            updated_at: new Date().toISOString()
          })
          .eq('id', user.id);

        if (updateError) throw updateError;

        URL.revokeObjectURL(previewUrl);
        setPhotoPreview(null);
        toast.success("Foto de perfil salva!");
      } catch (error) {
        console.error("Photo upload failed:", error);
        toast.error("Erro ao fazer upload da foto. Verifique se o bucket 'avatars' foi criado.");
      }
    };

    processAndUpload();
  };

  const handleEditMission = (m: Mission) => {
    setEditingMissionId(m.id);
    setMissionName(m.name);
    setMissionDesc(m.description || '');
    setNewMissionInstagramUrl(m.instagram_url || '');
    setMissionRegionalId(m.regional_id || '');
    setActiveTab('criar-missao');
  };

  const getCurrentLocation = () => {
    setGettingLocation(true);
    if (!navigator.geolocation) {
      toast.error("Geolocalização não é suportada pelo seu navegador.");
      setGettingLocation(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude
        });
        setGettingLocation(false);
        toast.success("Localização capturada com sucesso!");
      },
      (error) => {
        console.error("Error getting location:", error);
        toast.error("Não foi possível capturar sua localização.");
        setGettingLocation(false);
      },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
    );
  };

  const handleCreateMission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || (!isAdmin && !isCoordinator) || submittingMission) return;
    
    setSubmittingMission(true);
    setMissionError(null);
    try {
      const targetRegionalId = isCoordinator ? userProfile?.regional_id : missionRegionalId;

      if (editingMissionId) {
        const { error } = await supabase
          .from('missions')
          .update({
            name: missionName.trim(),
            description: missionDesc.trim(),
            instagram_url: newMissionInstagramUrl.trim(),
            regional_id: targetRegionalId || null,
            updated_at: new Date().toISOString()
          } as any)
          .eq('id', editingMissionId);
        if (error) throw error;
      } else {
        const { data: existing } = await supabase
          .from('missions')
          .select('id')
          .eq('name', missionName.trim())
          .maybeSingle();
        
        if (existing) {
          setMissionError("Já existe uma missão com este nome.");
          setSubmittingMission(false);
          return;
        }

        const missionData: any = {
          name: missionName.trim(),
          description: missionDesc.trim(),
          instagram_url: newMissionInstagramUrl.trim(),
          regional_id: targetRegionalId || null
        };
        
        // Only include created_by if it's a new mission
        missionData.created_by = user.id;

        const { error } = await supabase
          .from('missions')
          .insert([missionData]);
        if (error) throw error;
      }
      setMissionName('');
      setMissionDesc('');
      setMissionRegionalId('');
      setNewMissionInstagramUrl('');
      setEditingMissionId(null);
      setActiveTab('missoes');
      toast.success(editingMissionId ? "Missão atualizada!" : "Missão criada!");
    } catch (error) {
      handleSupabaseError(error, editingMissionId ? OperationType.UPDATE : OperationType.CREATE, 'missions');
    } finally {
      setSubmittingMission(false);
    }
  };

  const handleDeleteMission = async (id: string) => {
    if (!user || (!isAdmin && !isCoordinator)) return;
    
    // Safety check for coordinators: can only delete their own missions
    if (!isAdmin && isCoordinator) {
      const missionToDelete = missions.find(m => m.id === id);
      if (missionToDelete?.regional_id !== userProfile?.regional_id) {
        toast.error("Você só pode excluir missões da sua própria regional.");
        return;
      }
    }

    if (!confirm("Deseja realmente excluir esta Missão? Todos os registros de evangelização vinculados serão perdidos.")) return;
    
    try {
      // Se for um ID de demo ou não for um UUID válido, apenas removemos do estado local
      if (id && (id.toString().includes('demo') || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) {
        setMissions(prev => prev.filter(m => m.id !== id));
        toast.success("Missão excluída!");
        if (selectedMissionId === id) setSelectedMissionId('');
        return;
      }

      const { error } = await supabase
        .from('missions')
        .delete()
        .eq('id', id);
      if (error) throw error;
      
      setMissions(prev => prev.filter(m => m.id !== id));
      toast.success("Missão excluída!");
      if (selectedMissionId === id) setSelectedMissionId('');
    } catch (error) {
      handleSupabaseError(error, OperationType.DELETE, `missions/${id}`);
    }
  };

  const handleAddMinistry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || (!isAdmin) || !newMinistryName.trim() || submittingMinistry) return;
    setSubmittingMinistry(true);
    try {
      const { error } = await supabase
        .from('ministries')
        .insert([{
          name: newMinistryName.trim()
        }]);
      if (error) throw error;
      setNewMinistryName('');
      toast.success("Ministério adicionado!");
    } catch (error) {
      handleSupabaseError(error, OperationType.CREATE, 'ministries');
    } finally {
      setSubmittingMinistry(false);
    }
  };

  const handleAddRegional = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin || !newRegionalName.trim() || submittingRegional) return;
    setSubmittingRegional(true);
    try {
      if (editingRegionalId) {
        const { error } = await supabase
          .from('regionals')
          .update({ name: newRegionalName.trim() })
          .eq('id', editingRegionalId);
        if (error) throw error;
        toast.success("Regional atualizada!");
      } else {
        const { error } = await supabase
          .from('regionals')
          .insert([{
            name: newRegionalName.trim()
          }]);
        if (error) throw error;
        toast.success("Regional adicionada!");
      }
      setNewRegionalName('');
      setEditingRegionalId(null);
    } catch (error) {
      handleSupabaseError(error, OperationType.CREATE, 'regionals');
    } finally {
      setSubmittingRegional(false);
    }
  };

  const handleDeleteRegional = async (id: string) => {
    if (!user || !isAdmin) return;
    if (!confirm("Deseja realmente excluir esta Regional? Missões vinculadas ficarão sem regional.")) return;
    try {
      const { error } = await supabase
        .from('regionals')
        .delete()
        .eq('id', id);
      if (error) throw error;
      toast.success("Regional excluída!");
    } catch (error) {
      handleSupabaseError(error, OperationType.DELETE, `regionals/${id}`);
    }
  };

  const handleUpdateUserDetails = async (userId: string) => {
    if ((!isAdmin && !isCoordinator) || isUpdatingUser) return;
    
    // Safety check for coordinators: can only manage users in their own regional
    if (!isAdmin && isCoordinator) {
      const targetUser = allUsers.find(u => u.id === userId);
      if (targetUser?.regional_id !== userProfile?.regional_id) {
        toast.error("Você só pode gerenciar usuários da sua regional.");
        return;
      }
      
      // Coordinators cannot promote to admin or coordinator
      if (!canAssignRole(userProfile?.role, editUserRole) && !(userId === user?.id && editUserRole === userProfile?.role)) {
        toast.error("Você não tem permissão para atribuir este cargo.");
        return;
      }

      // Coordinators can only assign users to their own regional
      if (editUserRegionalId !== userProfile?.regional_id) {
        toast.error("Você só pode vincular usuários à sua própria regional.");
        return;
      }
    }

    setIsUpdatingUser(true);
    try {
      const { error } = await supabase
        .from('users')
        .update({
          role: editUserRole,
          ...(isAdmin ? (() => { const f = funcaoPorNome(editUserFuncao); return { funcao: editUserFuncao || null, area: f?.area ?? null }; })() : {}),
          mission_id: editUserMissionId || null,
          regional_id: editUserRegionalId || null,
          updated_at: new Date().toISOString()
        })
        .eq('id', userId);
      
      if (error) throw error;
      toast.success("Usuário atualizado com sucesso!");
      setEditingUserId(null);
    } catch (error) {
      handleSupabaseError(error, OperationType.UPDATE, `users/${userId}`);
    } finally {
      setIsUpdatingUser(false);
    }
  };

  const handleDeleteMinistry = async (id: string) => {
    if (!user || !isAdmin) return;
    try {
      const { error } = await supabase
        .from('ministries')
        .delete()
        .eq('id', id);
      if (error) throw error;
      toast.success("Ministério removido.");
    } catch (error) {
      handleSupabaseError(error, OperationType.DELETE, `ministries/${id}`);
    }
  };

  const handleUpdateUserRole = async (userId: string, role: string, missionId: string) => {
    if (!isAdmin && !isCoordinator && !isLeader) return;
    try {
      // Não tenta vincular uma missão demo no Supabase (que espera UUID)
      const isDemoMission = missionId && missionId.toString().includes('demo');
      const cleanMissionId = isDemoMission ? null : missionId;

      if (!isAdmin && !isCoordinator && isLeader) {
        const userToUpdate = allUsers.find(u => u.id === userId);
        if (userToUpdate?.mission_id !== userProfile?.mission_id) return;
        if (!canAssignRole(userProfile?.role, role)) return;
      }
      
      // Safety for coordinators
      if (!isAdmin && isCoordinator) {
        const userToUpdate = allUsers.find(u => u.id === userId);
        if (userToUpdate?.regional_id !== userProfile?.regional_id) return;
        if (!canAssignRole(userProfile?.role, role)) return;
      }

      const { error } = await supabase
        .from('users')
        .update({ role, mission_id: cleanMissionId })
        .eq('id', userId);
      if (error) throw error;
      toast.success("Cargo atualizado!");
    } catch (error) {
      handleSupabaseError(error, OperationType.UPDATE, `users/${userId}`);
    }
  };

  const handleSubmitContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !name || !selectedMissionId || submittingContact) return;

    if (selectedMissionId.toString().startsWith('demo-')) {
      toast.error("Não é possível adicionar registros a missões de demonstração no modo Supabase.");
      return;
    }

    // Safety check: ensure selected mission belongs to coordinator's regional
    if (isCoordinator && !isAdmin) {
      const isMyMission = missions.some(m => m.id === selectedMissionId);
      if (!isMyMission) {
        toast.error("Você não tem permissão para gerenciar registros nesta missão.");
        return;
      }
    }
    
    setSubmittingContact(true);
    setDuplicateError(null);

    try {
      const { data: duplicate } = await supabase
        .from('contacts')
        .select('id')
        .eq('mission_id', selectedMissionId)
        .eq('name', name)
        .eq('phone', phone || null)
        .neq('id', editingContactId || '00000000-0000-0000-0000-000000000000')
        .maybeSingle();

      if (duplicate) {
        setDuplicateError("Já existe um registro com este nome e telefone nesta missão.");
        setSubmittingContact(false);
        return;
      }

      const contactData: any = {
        name,
        phone: phone || null,
        instagram: instagram || null,
        address: address || null,
        location,
        status,
        evangelized_at: new Date(evangelizedAt + 'T12:00:00').toISOString(),
        mission_id: selectedMissionId
      };

      if (contactColumnMode.current === 'details') {
        contactData.details = details || null;
      } else if (contactColumnMode.current === 'observation') {
        contactData.observation = details || null;
      } else {
        contactData.details = details || null;
      }

      let success = false;
      let errorToThrow = null;

      try {
        if (editingContactId) {
          const { error } = await supabase
            .from('contacts')
            .update(contactData)
            .eq('id', editingContactId);
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from('contacts')
            .insert([{ ...contactData, created_by: user.id }]);
          if (error) throw error;
        }
        success = true;
        if (contactColumnMode.current === 'detect') {
          contactColumnMode.current = 'details';
        }
      } catch (err: any) {
        const errMsg = err?.message || String(err);
        if (contactColumnMode.current === 'detect' && (errMsg.includes('details') || errMsg.includes('column') || errMsg.includes('schema cache'))) {
          contactColumnMode.current = 'observation';
          delete contactData.details;
          contactData.observation = details || null;
          
          try {
            if (editingContactId) {
              const { error } = await supabase
                .from('contacts')
                .update(contactData)
                .eq('id', editingContactId);
              if (error) throw error;
            } else {
              const { error } = await supabase
                .from('contacts')
                .insert([{ ...contactData, created_by: user.id }]);
              if (error) throw error;
            }
            success = true;
          } catch (retryErr) {
            errorToThrow = retryErr;
          }
        } else {
          errorToThrow = err;
        }
      }

      if (!success && errorToThrow) {
        throw errorToThrow;
      }

      setName(''); setPhone(''); setInstagram(''); setAddress(''); setDetails(''); setStatus('Primeiro Contato'); setEvangelizedAt(safeFormat(new Date(), 'yyyy-MM-dd')); setLocation(null);
      setEditingContactId(null);
      setActiveTab('evangelizados');
      toast.success(editingContactId ? "Contato atualizado!" : "Contato adicionado!");
    } catch (error) {
      handleSupabaseError(error, editingContactId ? OperationType.UPDATE : OperationType.CREATE, 'contacts');
    } finally {
      setSubmittingContact(false);
    }
  };

  const handleEditContact = (contact: Contact) => {
    setEditingContactId(contact.id);
    setName(contact.name);
    setPhone(contact.phone || '');
    setInstagram(contact.instagram || '');
    setAddress(contact.address || '');
    setDetails(contact.details || '');
    setStatus(contact.status || 'Primeiro Contato');
    const dateStr = contact.evangelized_at || contact.created_at || new Date().toISOString();
    setEvangelizedAt(safeFormat(new Date(dateStr), 'yyyy-MM-dd'));
    setLocation(contact.location || null);
    setActiveTab('adicionar-evangelizado');
  };

  const handleDeleteContact = async (id: string) => {
    try { 
      if (id && id.toString().startsWith('demo-')) {
        setContacts(prev => prev.filter(c => c.id !== id));
        toast.success("Contato removido (modo demo).");
        setContactToDelete(null);
        return;
      }

      const { error } = await supabase
        .from('contacts')
        .delete()
        .eq('id', id);
      if (error) throw error;
      
      setContactToDelete(null);
      toast.success("Contato removido.");
      setContacts(prev => prev.filter(c => c.id !== id));
    } catch (error) { 
      handleSupabaseError(error, OperationType.DELETE, `contacts/${id}`);
    }
  };

  const openInMaps = (contact: Contact) => {
    let url = '';
    if (contact.location) {
      url = `https://www.google.com/maps/search/?api=1&query=${contact.location.latitude},${contact.location.longitude}`;
    } else if (contact.address) {
      url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(contact.address)}`;
    }
    if (url) window.open(url, '_blank');
  };

  const exportToCsv = () => {
    if (contacts.length === 0) return;
    const headers = ['Nome', 'Telefone', 'Instagram', 'Endereço', 'Status', 'Data Evangelização', 'Latitude', 'Longitude'];
    const csvContent = [
      headers.join(','),
      ...contacts.map(c => [
        c.name, c.phone || '', c.instagram || '', c.address || '', c.status || '',
        c.evangelized_at ? safeFormat(new Date(c.evangelized_at), 'yyyy-MM-dd HH:mm:ss') : (c.created_at ? safeFormat(new Date(c.created_at), 'yyyy-MM-dd HH:mm:ss') : ''),
        c.location?.latitude || '', c.location?.longitude || ''
      ].map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    ].join('\n');

    const missionName = missions.find(m => m.id === selectedMissionId)?.name || 'missao';
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `evangelizacao_${missionName.replace(/\s+/g, '_')}_${safeFormat(new Date(), 'yyyy-MM-dd')}.csv`;
    link.click();
  };

  const filteredContacts = useMemo(() => {
    return contacts.filter(c => {
      const matchesSearch = c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        c.phone?.includes(searchTerm) ||
        c.instagram?.toLowerCase().includes(searchTerm.toLowerCase());
      
      const contactDate = c.evangelized_at 
        ? safeFormat(new Date(c.evangelized_at), 'yyyy-MM-dd') 
        : c.created_at 
          ? safeFormat(new Date(c.created_at), 'yyyy-MM-dd')
          : '';
      const matchesDate = !dateFilter || contactDate === dateFilter;
      
      return matchesSearch && matchesDate;
    });
  }, [contacts, searchTerm, dateFilter]);

  const groupedContacts = useMemo(() => {
    const groups: { [date: string]: Contact[] } = {};
    filteredContacts.forEach(contact => {
      const dateStr = contact.evangelized_at || contact.created_at;
      const date = dateStr 
        ? safeFormat(startOfDay(new Date(dateStr)), 'yyyy-MM-dd')
        : 'Recentemente';
      if (!groups[date]) groups[date] = [];
      groups[date].push(contact);
    });
    return Object.entries(groups).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filteredContacts]);

  if (loading) return (
    <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center p-4">
      <div className="text-center w-full max-w-sm">
        <div className="relative mb-6 inline-block">
          <div className="w-16 h-16 border-4 border-orange-100 border-t-orange-500 rounded-full animate-spin mx-auto"></div>
          <div className="absolute inset-0 flex items-center justify-center">
            <img src="https://img.icons8.com/color/48/marker.png" alt="logo" className="w-6 h-6 animate-pulse" />
          </div>
        </div>
        <p className="text-slate-500 font-bold animate-pulse uppercase tracking-[0.2em] text-[10px]">EvanSh</p>
        <p className="text-slate-400 text-[9px] mt-1 font-medium italic">Iniciando aplicativo...</p>
        
        <div className="mt-12 space-y-4">
          <button 
            onClick={() => setLoading(false)} 
            className="w-full py-4 text-[10px] text-slate-400 border border-slate-200 rounded-2xl hover:bg-white hover:text-orange-500 hover:border-orange-200 uppercase font-black tracking-widest transition-all shadow-sm"
          >
            Entrar no Modo Offline / Demo
          </button>
          
          <p className="text-[10px] text-slate-300 leading-relaxed px-4">
            Se o aplicativo não carregar em 10 segundos, verifique se você configurou as variáveis <span className="font-mono text-slate-400">VITE_SUPABASE_URL</span> no seu painel do Netlify.
          </p>
          
          <button 
            onClick={() => window.location.reload()}
            className="text-[10px] text-orange-400 font-bold hover:underline"
          >
            Tentar Recarregar
          </button>
        </div>
      </div>
    </div>
  );

  if (!isConfigured) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-center">
        <div className="max-w-md w-full bg-white p-8 rounded-3xl shadow-xl border border-slate-100">
          <div className="w-20 h-20 bg-orange-50 rounded-full flex items-center justify-center mx-auto mb-6">
            <AlertTriangle className="w-10 h-10 text-orange-500" />
          </div>
          <h2 className="text-2xl font-bold text-slate-800 mb-4">Configuração Pendente</h2>
          <p className="text-sm text-slate-500 mb-6 bg-orange-50 p-4 rounded-2xl border border-orange-100 flex items-start gap-3 text-left">
            <Shield className="w-5 h-5 text-orange-500 shrink-0 mt-0.5" />
            <span>
              O aplicativo não conseguiu se conectar ao Supabase. <br /><br />
              <strong>Se você está no Netlify:</strong><br />
              1. Vá em "Site Configuration" &rarr; "Environment Variables" e adicione/corrija as chaves.<br />
              2. <strong>IMPORTANTE:</strong> Vá em "Deploys" &rarr; "Trigger deploy" &rarr; <strong>"Clear cache and deploy site"</strong>. As variáveis só funcionam após um novo deploy.<br /><br />
              Use a <strong>Publishable key</strong> como <code className="font-mono text-xs font-black">VITE_SUPABASE_ANON_KEY</code>.
            </span>
          </p>
          <button 
            onClick={() => window.location.reload()}
            className="w-full bg-orange-500 text-white font-bold py-4 rounded-2xl hover:bg-orange-600 shadow-lg active:scale-95 transition-all"
          >
            Recarregar Aplicativo
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <ErrorBoundary>
        <Toaster position="top-center" richColors />
        <div className="min-h-screen bg-gradient-to-br from-orange-500 to-orange-600 flex items-center justify-center p-6">
          <motion.div 
            initial={{ opacity: 0, scale: 0.9 }} 
            animate={{ opacity: 1, scale: 1 }} 
            className="bg-white p-8 rounded-3xl shadow-2xl w-full max-w-md relative"
          >
            <div className="absolute -top-12 left-1/2 -translate-x-1/2 bg-white p-3 rounded-full shadow-lg">
              <img src="https://img.icons8.com/color/96/marker.png" alt="EvanSh Logo" className="w-12 h-12" />
            </div>
            
            <div className="text-center mt-6 mb-8">
              <h1 className="text-2xl font-black text-slate-800">EvanSh</h1>
              <p className="text-slate-500 text-sm">{authMode === 'login' ? 'Entre com sua conta' : 'Crie sua conta de evangelista'}</p>
            </div>

            <form onSubmit={authMode === 'login' ? handleLogin : handleSignUp} className="space-y-4">
              {authMode === 'signup' && (
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase ml-1">Nome Completo</label>
                  <input
                    type="text"
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    className="w-full bg-slate-50 border-none rounded-xl px-4 py-3 text-slate-800 placeholder:text-slate-300 focus:ring-2 focus:ring-orange-500 transition-all outline-none"
                    placeholder="João da Silva"
                    required
                  />
                </div>
              )}
              
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase ml-1">E-mail</label>
                <input
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  className="w-full bg-slate-50 border-none rounded-xl px-4 py-3 text-slate-800 placeholder:text-slate-300 focus:ring-2 focus:ring-orange-500 transition-all outline-none"
                  placeholder="seu@email.com"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase ml-1">Senha</label>
                <input
                  type="password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  className="w-full bg-slate-50 border-none rounded-xl px-4 py-3 text-slate-800 placeholder:text-slate-300 focus:ring-2 focus:ring-orange-500 transition-all outline-none"
                  placeholder="••••••••"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full bg-orange-500 text-white font-bold py-4 rounded-xl shadow-lg hover:bg-orange-600 transition-all flex items-center justify-center gap-2"
              >
                {isLoggingIn ? (
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <LogIn className="w-5 h-5" />
                )}
                {authMode === 'login' ? 'Entrar' : 'Cadastrar'}
              </button>
            </form>
            <div className="mt-6 space-y-3">
              <div className="flex items-center gap-3 text-xs text-slate-400">
                <span className="h-px flex-1 bg-slate-200" />
                ou
                <span className="h-px flex-1 bg-slate-200" />
              </div>
              <GoogleLogin supabase={supabase as any} onError={(m: string) => alert(m)} />
              <p className="text-center text-xs text-slate-500">Use o mesmo e-mail do seu cadastro.</p>
            </div>

            <div className="mt-8 pt-6 border-t border-slate-100 text-center">
              <button
                onClick={() => setAuthMode(authMode === 'login' ? 'signup' : 'login')}
                className="text-orange-500 font-bold text-sm hover:underline"
              >
                {authMode === 'login' ? 'Não tem uma conta? Cadastre-se' : 'Já tem uma conta? Entre aqui'}
              </button>
            </div>
          </motion.div>
        </div>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-slate-50 pb-24">
        <Toaster position="top-center" richColors />
        {/* Header */}
      <header id="app-header" className="bg-white shadow-sm sticky top-0 z-[1000]">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button id="profile-trigger" onClick={() => {
              if (userProfile) {
                setProfileName(userProfile.display_name || user.user_metadata?.full_name || user.email?.split('@')[0] || "");
                setProfileMinistry(userProfile.ministry || "");
                setProfilePhone(userProfile.phone || "");
                setProfileMissionId(userProfile.mission_id || "");
              } else {
                setProfileName(user.user_metadata?.full_name || user.email?.split('@')[0] || "");
                setProfileMinistry("");
                setProfilePhone("");
                setProfileMissionId("");
              }
              setActiveTab('perfil');
            }} className="w-10 h-10 rounded-full bg-orange-100 overflow-hidden border-2 border-orange-200">
              {(photoPreview || userProfile?.photo_url || user.user_metadata?.avatar_url) ? <img src={photoPreview || userProfile?.photo_url || user.user_metadata?.avatar_url} alt="Profile" className="w-full h-full object-cover" referrerPolicy="no-referrer" /> : <UserIcon className="w-full h-full p-2 text-orange-500" />}
            </button>
            <div>
              <div className="flex items-center gap-1 mb-0.5 opacity-60">
                <img src="https://img.icons8.com/color/16/marker.png" alt="logo" className="w-2.5 h-2.5" />
                <span className="text-[7px] font-bold text-slate-500 uppercase tracking-[0.2em]">EvanSh</span>
              </div>
              <h1 className="text-sm font-bold text-slate-800 leading-tight">{userProfile?.display_name || user.user_metadata?.full_name || user.email?.split('@')[0] || 'Evangelista'}</h1>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[9px] bg-orange-100 text-orange-600 px-1.5 py-0.5 rounded font-bold uppercase">{userProfile?.role ? ROLE_SHORT[normalizeRole(userProfile.role)] : 'Usuário'}</span>
                {userProfile?.mission_id && (
                  <span className="text-[9px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-bold uppercase flex items-center gap-1">
                    <Target className="w-2.5 h-2.5" />
                    {missions.find(m => m.id === userProfile.mission_id)?.name || 'Missão'}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button 
              id="notifications-trigger"
              onClick={() => setActiveTab('notificacoes')} 
              className="p-2 text-slate-400 hover:text-orange-500 transition-colors relative" 
              title="Notificações"
            >
              <Bell className="w-5 h-5" />
              {notifications.filter(n => !n.read).length > 0 && (
                <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full border border-white"></span>
              )}
            </button>
            {(isAdmin || userProfile?.mission_id) && (
              <button id="export-button" onClick={exportToCsv} className="p-2 text-slate-400 hover:text-green-600 transition-colors" title="Exportar Planilha"><FileSpreadsheet className="w-5 h-5" /></button>
            )}
            <ThemeToggle variant="cycle" />
            <button id="logout-button" onClick={handleLogout} className="p-2 text-slate-400 hover:text-red-500 transition-colors" title="Sair"><LogOut className="w-5 h-5" /></button>
          </div>
        </div>
      </header>

      <main id="main-content" className="max-w-4xl mx-auto px-4 py-6 pb-24">
        {!isAdmin && !userProfile?.mission_id && activeTab !== 'perfil' ? (
          <div className="fixed inset-0 z-[2100] bg-slate-50 flex flex-col items-center justify-center px-6 text-center">
            <div className="absolute top-6 right-6">
              <button onClick={handleLogout} className="p-3 text-slate-400 hover:text-red-500 transition-colors flex items-center gap-2 font-bold text-sm">
                <LogOut className="w-5 h-5" /> Sair
              </button>
            </div>
            <div className="bg-orange-50 w-24 h-24 rounded-full flex items-center justify-center mb-8 animate-pulse">
              <Target className="w-12 h-12 text-orange-300" />
            </div>
            <h2 className="text-2xl font-bold text-slate-800 mb-4">Selecione sua Missão</h2>
            <p className="text-slate-500 max-w-xs mx-auto mb-8">
              Olá {userProfile?.display_name || 'Evangelista'}! Para começar a usar o aplicativo, você precisa declarar de qual missão faz parte.
            </p>
            <div className="w-full max-w-xs space-y-4">
              <div className="text-left">
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2 ml-1">Escolha sua Missão</label>
                <select 
                  className="w-full px-4 py-4 bg-white border border-slate-200 rounded-2xl text-sm font-bold text-slate-600 shadow-sm focus:ring-2 focus:ring-orange-500 outline-none"
                  value={profileMissionId}
                  onChange={(e) => setProfileMissionId(e.target.value)}
                >
                  <option value="">Selecione uma Missão...</option>
                  {missions.map(m => (
                    <option key={`mission-select-${m.id}`} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </div>
              <button 
                onClick={handleSaveProfile}
                disabled={!profileMissionId || savingProfile}
                className="w-full bg-orange-500 text-white px-8 py-4 rounded-2xl font-bold shadow-lg hover:bg-orange-600 transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {savingProfile ? "Processando..." : "Confirmar Missão e Entrar"}
              </button>
              <button 
                onClick={() => {
                  if (userProfile) {
                    setProfileName(userProfile.display_name || user.user_metadata?.full_name || user.email?.split('@')[0] || "");
                    setProfileMinistry(userProfile.ministry || "");
                    setProfilePhone(userProfile.phone || "");
                    setProfileMissionId(userProfile.mission_id || "");
                  } else {
                    setProfileName(user.user_metadata?.full_name || user.email?.split('@')[0] || "");
                    setProfileMinistry("");
                    setProfilePhone("");
                    setProfileMissionId("");
                  }
                  setActiveTab('perfil');
                }}
                className="w-full text-slate-400 text-xs font-bold hover:text-slate-600 transition-colors"
              >
                Completar meu perfil primeiro
              </button>
            </div>
          </div>
        ) : (
          <>
            {activeTab === 'evangelizados' && (
          <div className="animate-in fade-in duration-500">
            {/* Mission Header */}
            <div className="mb-6">
              <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Missão Ativa</label>
              <div className="flex items-center gap-3">
                {selectedMissionId ? (
                  <div className="bg-orange-500 text-white px-6 py-3 rounded-2xl font-bold shadow-md flex items-center gap-2">
                    <Target className="w-5 h-5" />
                    {missions.find(m => m.id === selectedMissionId)?.name || 'Missão Selecionada'}
                  </div>
                ) : (
                  <div className="bg-slate-100 text-slate-400 px-6 py-3 rounded-2xl font-bold italic">
                    Nenhuma missão selecionada
                  </div>
                )}
                <button 
                  onClick={() => setActiveTab('missoes')}
                  className="text-orange-500 text-xs font-bold hover:underline"
                >
                  Alterar Missão
                </button>
              </div>
            </div>

            {/* Search Bar */}
            <div className="flex gap-2 mb-8">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input type="text" placeholder="Buscar evangelizados..." className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-orange-500 transition-all shadow-sm" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
              </div>
              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                <input type="date" className="pl-9 pr-4 py-3 bg-white border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-orange-500 transition-all shadow-sm text-sm font-bold text-slate-600" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} />
                {dateFilter && (
                  <button onClick={() => setDateFilter('')} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600">
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Grouped Contacts List */}
            <div className="space-y-8">
              {groupedContacts.map(([dateKey, groupContacts], idx) => (
                <div key={`group-${dateKey}-${idx}-${groupContacts.length}`} className="space-y-4">
                  <div className="flex items-center gap-2 px-2">
                    <Calendar className="w-4 h-4 text-orange-500" />
                    <h2 className="text-sm font-bold text-slate-400 uppercase tracking-widest">{dateKey === 'Recentemente' ? 'Recentemente' : safeFormat(new Date(dateKey + 'T12:00:00'), "EEEE, d 'de' MMMM", { locale: ptBR })}</h2>
                  </div>
                  <div className="space-y-3">
                    <AnimatePresence mode="popLayout">
                      {groupContacts.map((contact) => (
                        <motion.div key={`contact-${contact.id}`} layout initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="bg-white p-4 rounded-2xl shadow-sm border border-slate-100 group">
                          <div className="flex justify-between items-start mb-2">
                            <div>
                              <div className="flex items-center gap-2 mb-1">
                                <h3 className="text-lg font-bold text-slate-800">{contact.name}</h3>
                                {contact.status && (
                                  <span className={cn(
                                    "text-[8px] px-1.5 py-0.5 rounded font-bold uppercase",
                                    contact.status === 'Primeiro Contato' ? "bg-blue-100 text-blue-600" :
                                    contact.status === 'Á Contactar' ? "bg-yellow-100 text-yellow-600" :
                                    contact.status === 'Recusa de Contato' ? "bg-red-100 text-red-600" :
                                    "bg-slate-100 text-slate-600"
                                  )}>
                                    {contact.status}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                <div className="flex items-center gap-1.5">
                                  <Clock className="w-3 h-3 text-slate-400" />
                                  <p className="text-[10px] text-slate-400 font-medium">{contact.evangelized_at ? safeFormat(new Date(contact.evangelized_at), "HH:mm") : contact.created_at ? safeFormat(new Date(contact.created_at), "HH:mm") : 'Agora'}</p>
                                </div>
                                <div className="flex items-center gap-1.5 bg-orange-50 px-2 py-0.5 rounded-full border border-orange-100">
                                  <UserIcon className="w-2.5 h-2.5 text-orange-500" />
                                  <p className="text-[9px] text-orange-700 font-black uppercase tracking-tight">
                                    {(() => {
                                      const creator = allUsers.find(u => u.id === contact.created_by);
                                      return creator?.display_name || creator?.email?.split('@')[0] || (contact.created_by === user?.id ? (userProfile?.display_name || 'Você') : 'Membro');
                                    })()}
                                  </p>
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1">
                              {(isAdmin || isCoordinator || isLeader || (isMember && contact.created_by === user?.id)) && (
                                <>
                                  <button onClick={() => handleEditContact(contact)} className="p-2 text-slate-400 hover:text-orange-500 transition-colors"><Pencil className="w-4 h-4" /></button>
                                  <button onClick={() => setContactToDelete(contact.id)} className="p-2 text-slate-400 hover:text-red-500 transition-colors"><Trash2 className="w-4 h-4" /></button>
                                </>
                              )}
                            </div>
                          </div>
                          
                          {contact.details && (
                            <div className="mt-3 bg-slate-50 p-3 rounded-xl border border-slate-100">
                              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 flex items-center gap-1.5">
                                <FileSpreadsheet className="w-3 h-3" /> Detalhes
                              </p>
                              <p className="text-xs text-slate-600 leading-relaxed italic">"{contact.details}"</p>
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                            {contact.phone && (
                              <a 
                                href={`https://wa.me/${contact.phone.replace(/\D/g, '').length <= 11 ? '55' + contact.phone.replace(/\D/g, '') : contact.phone.replace(/\D/g, '')}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-2 text-slate-600 text-sm hover:text-green-600 transition-colors"
                              >
                                <Phone className="w-4 h-4 text-orange-400" />
                                <span>{contact.phone}</span>
                              </a>
                            )}
                            {contact.instagram && (
                              <a 
                                href={`https://www.instagram.com/${contact.instagram.replace('@', '')}/`} 
                                target="_blank" 
                                rel="noopener noreferrer" 
                                className="flex items-center gap-2 text-slate-600 text-sm hover:text-orange-500 transition-colors"
                              >
                                <Instagram className="w-4 h-4 text-orange-400" />
                                <span>@{contact.instagram.replace('@', '')}</span>
                              </a>
                            )}
                            {contact.address && <div className="flex items-center gap-2 text-slate-600 text-sm col-span-full"><MapPin className="w-4 h-4 text-orange-400" /><span className="line-clamp-1">{contact.address}</span></div>}
                          </div>
                          {(contact.location || contact.address) && (
                            <button onClick={() => openInMaps(contact)} className="mt-4 w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-orange-50 text-orange-600 rounded-xl font-semibold hover:bg-orange-100 transition-colors text-sm">
                              <Navigation className="w-4 h-4" /> Ver no Mapa
                            </button>
                          )}
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                </div>
              ))}
              {groupedContacts.length === 0 && (
                <div className="text-center py-16">
                  <div className="bg-slate-100 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6"><Target className="w-10 h-10 text-slate-300" /></div>
                  <p className="text-slate-500 font-medium">Nenhum registro nesta missão.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'missoes' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-6">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-2xl font-bold text-slate-800">Missões</h2>
              {(isAdmin || isCoordinator) && (
                <button onClick={() => { setEditingMissionId(null); setMissionName(''); setMissionDesc(''); setNewMissionInstagramUrl(''); setActiveTab('criar-missao'); }} className="bg-orange-500 text-white px-4 py-2 rounded-xl text-sm font-bold hover:bg-orange-600 shadow-md transition-all">
                  + Nova Missão
                </button>
              )}
            </div>

            <div className="relative mb-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
              <input 
                type="text" 
                placeholder="Buscar missões..." 
                className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-orange-500 transition-all shadow-sm" 
                value={missionSearchTerm} 
                onChange={(e) => setMissionSearchTerm(e.target.value)} 
              />
            </div>
            
            <div className="grid gap-4">
              {missions
                .filter(m => {
                  if (isAdmin) return true;
                  // If unassigned leader or coordinator, show all so they can find their mission/regional
                  if (isCoordinator && !userProfile?.regional_id) return true;
                  if (isLeader && !userProfile?.mission_id) return true;
                  if (isMember && !userProfile?.mission_id) return true;
                  
                  // If assigned, filter according to responsibility
                  if (isCoordinator) return m.regional_id === userProfile?.regional_id;
                  if (isLeader) return m.id === userProfile?.mission_id;
                  if (isMember) return m.id === userProfile?.mission_id;
                  
                  return true;
                })
                .filter(m => 
                  m.name.toLowerCase().includes(missionSearchTerm.toLowerCase()) ||
                  (m.description || '').toLowerCase().includes(missionSearchTerm.toLowerCase())
                )
                .map(m => (
                <div key={`mission-card-${m.id}`} className={cn(
                  "p-5 rounded-2xl border transition-all cursor-pointer",
                  selectedMissionId === m.id ? "bg-white border-orange-500 shadow-lg ring-1 ring-orange-500" : "bg-white border-slate-100 shadow-sm hover:border-orange-200"
                )} onClick={() => { setSelectedMissionId(m.id); setActiveTab('evangelizados'); }}>
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-lg font-bold text-slate-800">{m.name}</h3>
                        {regionals.find(r => r.id === m.regional_id) && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-500 font-bold uppercase">
                            {regionals.find(r => r.id === m.regional_id)?.name}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-500 mt-1">{m.description || 'Sem descrição'}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {m.instagram_url && (
                        <a 
                          href={m.instagram_url.startsWith('http') ? m.instagram_url : `https://instagram.com/${m.instagram_url.replace('@', '')}`} 
                          target="_blank" 
                          rel="noopener noreferrer" 
                          className="bg-pink-50 text-pink-600 p-2 rounded-xl hover:bg-pink-100 transition-colors"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Instagram className="w-4 h-4" />
                        </a>
                      )}
                      {(isAdmin || (isCoordinator && m.regional_id === userProfile?.regional_id)) && (
                        <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                          <button 
                            onClick={() => handleEditMission(m)}
                            className="bg-slate-50 text-slate-400 p-2 rounded-xl hover:bg-slate-100 transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button 
                            onClick={() => handleDeleteMission(m.id)}
                            className="bg-red-50 text-red-400 p-2 rounded-xl hover:bg-red-100 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                      {selectedMissionId === m.id && <div className="bg-orange-500 text-white p-1 rounded-full"><Check className="w-4 h-4" /></div>}
                    </div>
                  </div>
                  <div className="mt-4 flex items-center gap-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> {safeFormat(new Date(m.created_at), "dd/MM/yyyy")}</span>
                    <span className="flex items-center gap-1"><Users className="w-3 h-3" /> {allUsers.filter(u => u.mission_id === m.id).length} Membros</span>
                    <span className="flex items-center gap-1 text-orange-500"><Target className="w-3 h-3" /> {missionStats[m.id] || 0} Evangelizados (90d)</span>
                  </div>
                </div>
              ))}
              {missions.length === 0 && (
                <div className="text-center py-20 bg-slate-50 rounded-[32px] border border-dashed border-slate-200">
                  <div className="bg-white w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6 shadow-sm"><Target className="w-10 h-10 text-slate-300" /></div>
                  <h3 className="text-lg font-bold text-slate-800 mb-2">Nenhuma missão encontrada</h3>
                  <p className="text-slate-500 max-w-xs mx-auto text-sm">Ainda não há missões cadastradas ou você não está vinculado a nenhuma.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'mapa' && (isAdmin || isCoordinator || isLeader || userProfile?.mission_id) && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-6"
          >
            <div className="bg-white p-6 md:p-8 rounded-[32px] shadow-xl border border-slate-100">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 mb-8">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 bg-orange-500 rounded-[22px] flex items-center justify-center shadow-lg shadow-orange-200 shrink-0">
                    <MapIcon className="w-7 h-7 text-white" />
                  </div>
                  <div>
                    <h2 className="text-2xl font-black text-slate-800 tracking-tight">Mapa Estratégico</h2>
                    <p className="text-slate-500 text-sm font-medium">Gestão geográfica da evangelização</p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 bg-slate-50 p-2 rounded-[24px] border border-slate-100">
                  {(isAdmin || isCoordinator) && (
                    <div className="relative flex-1 sm:w-64">
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input 
                        type="text" 
                        placeholder="Buscar missão..." 
                        className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-2xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-orange-500 transition-all shadow-sm" 
                        value={missionMapSearchTerm} 
                        onChange={(e) => setMissionMapSearchTerm(e.target.value)} 
                      />
                    </div>
                  )}
                  <div className="relative flex-1 sm:w-64">
                    <Filter className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    <select 
                      className="w-full pl-10 pr-10 py-2.5 bg-white border border-slate-200 rounded-2xl text-xs font-black text-slate-700 outline-none focus:ring-2 focus:ring-orange-500 appearance-none shadow-sm cursor-pointer"
                      value={selectedMissionIdForMap || ((isAdmin || isCoordinator) ? '' : userProfile?.mission_id || '')}
                      onChange={(e) => setSelectedMissionIdForMap(e.target.value)}
                      disabled={!isAdmin && !isCoordinator}
                    >
                      {(isAdmin || isCoordinator) && <option value="">Minhas Missões</option>}
                      {missions
                        .filter(m => isAdmin || (isCoordinator && m.regional_id === userProfile?.regional_id) || m.id === userProfile?.mission_id)
                        .filter(m => m.name.toLowerCase().includes(missionMapSearchTerm.toLowerCase()))
                        .map(m => (
                        <option key={`mission-map-filter-${m.id}`} value={m.id}>{m.name}</option>
                      ))}
                    </select>
                    <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-[32px] overflow-hidden border-4 border-slate-50 shadow-inner">
                <LocationMap 
                  contacts={contacts.filter(c => !selectedMissionIdForMap || c.mission_id === selectedMissionIdForMap)} 
                  strategyPoints={strategyPoints}
                />
              </div>
              
              {selectedMissionIdForMap && (
                <div className="mt-10 space-y-8">
                  {/* Strategy Management (Merged) */}
                  <div className="p-1 bg-slate-50 rounded-[40px] border border-slate-100 shadow-inner">
                    <div className="bg-white p-6 md:p-8 rounded-[36px] shadow-sm border border-slate-100">
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-8">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-orange-100 rounded-2xl flex items-center justify-center">
                            <Target className="w-5 h-5 text-orange-600" />
                          </div>
                          <div>
                            <h4 className="text-lg font-black text-slate-800 tracking-tight leading-none">Estratégias</h4>
                            <p className="text-slate-400 text-[10px] font-bold uppercase tracking-widest mt-1">Planejamento de Campo</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="relative flex-1 md:w-64">
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                            <input 
                              type="text" 
                              placeholder="Buscar..." 
                              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold outline-none focus:ring-2 focus:ring-orange-500 transition-all" 
                              value={strategySearchTerm} 
                              onChange={(e) => setStrategySearchTerm(e.target.value)} 
                            />
                          </div>
                          {(isAdmin || isCoordinator || isLeader) && (
                            <button 
                              onClick={() => setActiveTab('adicionar-estrategia')}
                              className="bg-orange-500 text-white w-10 h-10 rounded-2xl flex items-center justify-center hover:bg-orange-600 transition-all shadow-lg shadow-orange-100 shrink-0 active:scale-90"
                              title="Nova Estratégia"
                            >
                              <Plus className="w-6 h-6" />
                            </button>
                          )}
                          {(isAdmin || isCoordinator || isLeader) && (
                            <button 
                              onClick={handleSaveStrategy}
                              disabled={isSavingStrategy}
                              className="bg-emerald-500 text-white w-10 h-10 rounded-2xl flex items-center justify-center hover:bg-emerald-600 transition-all shadow-lg shadow-emerald-100 shrink-0 active:scale-90 disabled:opacity-50"
                              title="Salvar Alterações"
                            >
                              {isSavingStrategy ? (
                                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                              ) : (
                                <Check className="w-5 h-5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                    {/* Strategy List */}

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {strategyPoints
                        .filter(point => 
                          point.label.toLowerCase().includes(strategySearchTerm.toLowerCase()) ||
                          point.address.toLowerCase().includes(strategySearchTerm.toLowerCase()) ||
                          (point.observations || '').toLowerCase().includes(strategySearchTerm.toLowerCase())
                        )
                        .map((point, idx) => (
                        <div key={`strategy-point-${point.id || `temp-${idx}-${point.label}`}`} className={cn(
                          "bg-slate-50/50 p-4 rounded-[28px] border transition-all hover:bg-white hover:shadow-xl hover:shadow-slate-200/50 group",
                          editingPointIndex === idx ? "border-orange-500 ring-4 ring-orange-50" : "border-slate-100"
                        )}>
                          <div className="flex items-start justify-between gap-3 mb-4">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className={cn(
                                "w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 shadow-sm",
                                point.status === 'Realizado' ? "bg-emerald-500 text-white" : 
                                point.status === 'Cancelado' ? "bg-slate-400 text-white" : "bg-orange-500 text-white"
                              )}>
                                <MapPin className="w-5 h-5" />
                              </div>
                              <div className="min-w-0">
                                <h5 className="text-sm font-black text-slate-800 truncate leading-tight">{point.label}</h5>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                  <span className={cn(
                                    "text-[8px] px-2 py-0.5 rounded-full font-black uppercase tracking-widest",
                                    point.status === 'Realizado' ? "bg-emerald-100 text-emerald-600" : 
                                    point.status === 'Cancelado' ? "bg-slate-200 text-slate-600" : "bg-orange-100 text-orange-600"
                                  )}>
                                    {point.status}
                                  </span>
                                  {point.type === 'Rotineira' && (
                                    <span className="text-[8px] px-2 py-0.5 rounded-full font-black uppercase tracking-widest bg-blue-100 text-blue-600">
                                      {point.recurrence !== 'Nenhuma' ? point.recurrence : 'Rotina'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="space-y-2 mb-4">
                            <div className="flex items-center gap-2 text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                              <Navigation className="w-3.5 h-3.5 shrink-0 text-orange-400" />
                              <p className="text-[10px] font-bold truncate flex-1">{point.address}</p>
                              <a 
                                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(point.address)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-7 h-7 bg-white text-slate-400 rounded-lg flex items-center justify-center hover:bg-orange-500 hover:text-white transition-all shrink-0 shadow-sm border border-slate-100"
                                title="Ver no Mapa"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 flex items-center gap-2">
                                <Calendar className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                                <p className="text-[10px] font-black text-slate-700">{point.date ? safeFormat(new Date(point.date + 'T12:00:00'), "dd/MM") : 'N/A'}</p>
                              </div>
                              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 flex items-center gap-2">
                                <Clock className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                                <p className="text-[10px] font-black text-slate-700">{point.start_time}</p>
                              </div>
                            </div>
                          </div>

                          <div className="pt-4 border-t border-slate-100 space-y-4">
                            {(isAdmin || isCoordinator || isLeader || point.created_by === user?.id) && (
                              <div className="flex items-center gap-1 bg-slate-100/50 p-1 rounded-2xl border border-slate-200/50">
                                <button 
                                  onClick={() => handleUpdateStrategyPointStatus(idx, 'A realizar')}
                                  className={cn(
                                    "flex-1 px-2 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all",
                                    point.status === 'A realizar' ? "bg-orange-500 text-white shadow-lg shadow-orange-200" : "text-slate-400 hover:bg-white"
                                  )}
                                >
                                  A realizar
                                </button>
                                <button 
                                  onClick={() => handleUpdateStrategyPointStatus(idx, 'Realizado')}
                                  className={cn(
                                    "flex-1 px-2 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all",
                                    point.status === 'Realizado' ? "bg-emerald-500 text-white shadow-lg shadow-emerald-200" : "text-slate-400 hover:bg-white"
                                  )}
                                >
                                  Realizado
                                </button>
                                <button 
                                  onClick={() => handleUpdateStrategyPointStatus(idx, 'Cancelado')}
                                  className={cn(
                                    "flex-1 px-2 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all",
                                    point.status === 'Cancelado' ? "bg-slate-500 text-white shadow-lg shadow-slate-200" : "text-slate-400 hover:bg-white"
                                  )}
                                >
                                  Cancelado
                                </button>
                              </div>
                            )}

                            <div className="flex items-center justify-between gap-2">
                              <div className="flex -space-x-1.5 overflow-hidden">
                                {point.assigned_user_ids?.slice(0, 3).map(uid => {
                                  const u = allUsers.find(user => user.id === uid);
                                  return (
                                    <div key={`assigned-avatar-${point.id}-${uid}`} className="w-7 h-7 rounded-xl bg-orange-100 border-2 border-white flex items-center justify-center text-[9px] font-black text-orange-600 shadow-sm" title={u?.display_name}>
                                      {u?.display_name?.charAt(0) || '?'}
                                    </div>
                                  );
                                })}
                                {point.assigned_user_ids && point.assigned_user_ids.length > 3 && (
                                  <div className="w-7 h-7 rounded-xl bg-slate-100 border-2 border-white flex items-center justify-center text-[9px] font-black text-slate-500 shadow-sm">
                                    +{point.assigned_user_ids.length - 3}
                                  </div>
                                )}
                                {(!point.assigned_user_ids || point.assigned_user_ids.length === 0) && (
                                  <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest ml-1">Sem escala</p>
                                )}
                              </div>

                              <div className="flex items-center gap-1">
                                <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-100 shadow-sm mr-1">
                                  <button 
                                    onClick={() => {
                                      const link = `${window.location.origin}${window.location.pathname}?actionId=${point.id}&missionId=${selectedMissionIdForMap}`;
                                      const message = `Olá! Confira esta ação de evangelização: ${point.label}\nLocal: ${point.address}\nData: ${point.date}\nConfirme sua presença aqui: ${link}`;
                                      const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;
                                      window.open(whatsappUrl, '_blank');
                                    }}
                                    className="w-8 h-8 text-emerald-600 hover:bg-emerald-50 rounded-lg flex items-center justify-center transition-all"
                                    title="WhatsApp"
                                  >
                                    <Share2 className="w-4 h-4" />
                                  </button>
                                  <button 
                                    onClick={() => {
                                      const link = `${window.location.origin}${window.location.pathname}?actionId=${point.id}&missionId=${selectedMissionIdForMap}`;
                                      navigator.clipboard.writeText(link);
                                      toast.success("Link copiado!");
                                    }}
                                    className="w-8 h-8 text-orange-600 hover:bg-orange-50 rounded-lg flex items-center justify-center transition-all"
                                    title="Copiar Link"
                                  >
                                    <Copy className="w-4 h-4" />
                                  </button>
                                  <a 
                                    href={generateGoogleCalendarLink(point)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-8 h-8 text-blue-600 hover:bg-blue-50 rounded-lg flex items-center justify-center transition-all"
                                    title="Google Agenda"
                                  >
                                    <CalendarPlus className="w-4 h-4" />
                                  </a>
                                </div>

                                {(isAdmin || isCoordinator || isLeader || point.created_by === user?.id) && (
                                  <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-100 shadow-sm">
                                    <button 
                                      onClick={() => { handleEditStrategyPoint(idx); setActiveTab('adicionar-estrategia'); }}
                                      className="w-8 h-8 text-slate-400 hover:text-orange-500 rounded-lg transition-all hover:bg-orange-50 flex items-center justify-center"
                                      title="Editar"
                                    >
                                      <Pencil className="w-4 h-4" />
                                    </button>
                                    <button 
                                      onClick={() => handleRemoveStrategyPoint(idx)}
                                      className="w-8 h-8 text-slate-400 hover:text-red-500 rounded-lg transition-all hover:bg-red-50 flex items-center justify-center"
                                      title="Excluir"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                      {strategyPoints.length === 0 && (
                        <div className="py-12 text-center bg-white rounded-[32px] border border-dashed border-slate-200">
                          <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4">
                            <Target className="w-8 h-8 text-slate-300" />
                          </div>
                          <p className="text-slate-400 font-medium">Nenhuma estratégia definida para esta missão.</p>
                          {(isAdmin || isCoordinator || isLeader) && (
                            <button 
                              onClick={() => {
                                handleCancelEditPoint();
                                setActiveTab('adicionar-estrategia');
                              }}
                              className="mt-4 text-orange-500 font-bold hover:underline"
                            >
                              Criar primeira estratégia
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-8">
                <div className="bg-slate-50 p-6 rounded-3xl border border-slate-100">
                  <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-6">Distribuição por Status</h4>
                  <div className="h-[250px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={[
                            { name: 'Primeiro Contato', value: contacts.filter(c => c.status === 'Primeiro Contato').length, color: '#f97316' },
                            { name: 'Á Contactar', value: contacts.filter(c => c.status === 'Á Contactar').length, color: '#3b82f6' },
                            { name: 'Recusa', value: contacts.filter(c => c.status === 'Recusa' || !c.status).length, color: '#ef4444' },
                          ].filter(d => d.value > 0)}
                          cx="50%"
                          cy="50%"
                          innerRadius={60}
                          outerRadius={80}
                          paddingAngle={5}
                          dataKey="value"
                        >
                          {([
                            { name: 'Primeiro Contato', value: contacts.filter(c => c.status === 'Primeiro Contato').length, color: '#f97316' },
                            { name: 'Á Contactar', value: contacts.filter(c => c.status === 'Á Contactar').length, color: '#3b82f6' },
                            { name: 'Recusa', value: contacts.filter(c => c.status === 'Recusa' || !c.status).length, color: '#ef4444' },
                          ].filter(d => d.value > 0)).map((entry) => (
                            <Cell key={`pie-cell-${entry.name}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <RechartsTooltip 
                          contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                        />
                        <Legend verticalAlign="bottom" height={36}/>
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-slate-50 p-6 rounded-3xl border border-slate-100">
                  <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-6">Evangelizados por Missão</h4>
                  <div className="h-[250px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={missions.map(m => ({
                          name: `${m.name} (${m.id.substring(0, 4)})`, // Use name + partial ID to ensure uniqueness
                          total: missionStats[m.id] || 0
                        })).sort((a, b) => b.total - a.total).slice(0, 5)}
                        layout="vertical"
                        margin={{ left: 20, right: 30 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} stroke="#e2e8f0" />
                        <XAxis type="number" hide />
                        <YAxis 
                          dataKey="name" 
                          type="category" 
                          axisLine={false} 
                          tickLine={false} 
                          tick={{ fontSize: 10, fontWeight: 'bold', fill: '#64748b' }}
                        />
                        <RechartsTooltip 
                          cursor={{ fill: 'transparent' }}
                          contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                        />
                        <Bar dataKey="total" fill="#f97316" radius={[0, 4, 4, 0]} barSize={20} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
              
              <div className="mt-8 p-6 bg-slate-50 rounded-2xl border border-slate-100">
                <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-4">Resumo de Localização</h4>
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-white p-4 rounded-xl border border-slate-100">
                    <div className="text-xs text-slate-500 uppercase font-bold mb-1">Total de Pontos</div>
                    <div className="text-2xl font-bold text-slate-800">
                      {contacts.filter(c => c.location).length}
                    </div>
                  </div>
                  <div className="bg-white p-4 rounded-xl border border-slate-100">
                    <div className="text-xs text-slate-500 uppercase font-bold mb-1">Missão Atual</div>
                    <div className="text-2xl font-bold text-slate-800">
                      {missions.find(m => m.id === selectedMissionId)?.name || 'Nenhuma'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {activeTab === 'admin' && (isAdmin || isCoordinator || (isLeader && userProfile?.mission_id)) && (
          <div className="animate-in fade-in slide-in-from-right-4 duration-500 space-y-8">
            <div className="space-y-6">
              <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2"><Shield className="w-6 h-6 text-orange-500" /> Painel de Gestão</h2>
              
              {(isAdmin || isCoordinator || isLeader) && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest">Gestão de Membros</h3>
                    <div className="relative w-48">
                      <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400" />
                      <input 
                        type="text" 
                        placeholder="Buscar membros..." 
                        className="w-full pl-7 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-[10px] focus:outline-none focus:ring-2 focus:ring-orange-500 transition-all" 
                        value={adminSearchTerm} 
                        onChange={(e) => setAdminSearchTerm(e.target.value)} 
                      />
                    </div>
                  </div>
                  <div className="space-y-3">
                    {allUsers
                      .filter(u => 
                        isAdmin || 
                        (isCoordinator && u.regional_id === userProfile?.regional_id) ||
                        (isLeader && u.mission_id === userProfile?.mission_id)
                      )
                      .filter(u => 
                        (u.display_name || '').toLowerCase().includes(adminSearchTerm.toLowerCase()) ||
                        (u.email || '').toLowerCase().includes(adminSearchTerm.toLowerCase()) ||
                        (u.phone || '').includes(adminSearchTerm)
                      )
                      .map(u => (
                        <div key={`member-gestao-${u.id}`} className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-slate-100 overflow-hidden">
                              {u.photo_url ? <img src={u.photo_url} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" /> : <UserIcon className="w-full h-full p-2 text-slate-400" />}
                            </div>
                            <div>
                              <p className="font-bold text-slate-800">{u.display_name || 'Sem nome'}</p>
                              <div className="flex flex-wrap gap-1 mt-0.5">
                                <span className={cn("text-[8px] px-1.5 py-0.5 rounded-full font-black uppercase text-white", 
                                  normalizeRole(u.role) === 'admin' ? "bg-red-500" : 
                                  normalizeRole(u.role) === 'regional_coordinator' ? "bg-purple-500" : 
                                  normalizeRole(u.role) === 'mission_coordinator' ? "bg-orange-500" : 
                                  normalizeRole(u.role) === 'sector_coordinator' ? "bg-amber-500" : "bg-slate-400"
                                )}>
                                  {ROLE_SHORT[normalizeRole(u.role)]}
                                </span>
                                {u.funcao && (
                                  <span className="text-[8px] px-1.5 py-0.5 rounded-full font-black uppercase bg-slate-100 text-slate-600">
                                    {u.funcao}{u.area ? ` · ${AREA_LABEL[u.area as Area] || u.area}` : ''}
                                  </span>
                                )}
                                {regionals.find(r => r.id === u.regional_id) && (
                                  <span className="text-[8px] px-1.5 py-0.5 rounded-full font-black uppercase bg-blue-500 text-white">
                                    R: {regionals.find(r => r.id === u.regional_id)?.name}
                                  </span>
                                )}
                                {missions.find(m => m.id === u.mission_id) && (
                                  <span className="text-[8px] px-1.5 py-0.5 rounded-full font-black uppercase bg-orange-100 text-orange-600">
                                    M: {missions.find(m => m.id === u.mission_id)?.name}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          
                          {(isAdmin || (isCoordinator && u.regional_id === userProfile?.regional_id)) && (
                            <button 
                              onClick={() => {
                                setEditingUserId(u.id);
                                setEditUserRole(normalizeRole(u.role));
                                setEditUserFuncao(u.funcao || '');
                                setEditUserMissionId(u.mission_id || '');
                                setEditUserRegionalId(u.regional_id || '');
                              }}
                              className="p-2 hover:bg-slate-50 rounded-xl text-slate-400 hover:text-orange-500 transition-all"
                            >
                              <Settings className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {isAdmin && (
                <div className="pt-6 border-t border-slate-200 space-y-4">
                  <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest mb-4">Gestão de Regionais</h3>
                  <form onSubmit={handleAddRegional} className="flex gap-2">
                    <input 
                      required 
                      type="text" 
                      placeholder={editingRegionalId ? "Nome da Regional" : "Nova Regional"} 
                      className="flex-1 px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm"
                      value={newRegionalName}
                      onChange={(e) => setNewRegionalName(e.target.value)}
                    />
                    <div className="flex gap-1">
                      <button 
                        type="submit" 
                        disabled={submittingRegional}
                        className="bg-orange-500 text-white px-4 py-2 rounded-xl text-sm font-bold hover:bg-orange-600 disabled:opacity-50"
                      >
                        {submittingRegional ? "..." : (editingRegionalId ? "Salvar" : "Criar")}
                      </button>
                      {editingRegionalId && (
                        <button 
                          type="button" 
                          onClick={() => { setEditingRegionalId(null); setNewRegionalName(''); }}
                          className="bg-slate-200 text-slate-600 px-4 py-2 rounded-xl text-sm font-bold hover:bg-slate-300"
                        >
                          X
                        </button>
                      )}
                    </div>
                  </form>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                    {regionals.map(r => (
                      <div key={`regional-list-${r.id}`} className="bg-white p-4 rounded-2xl border border-slate-100 flex items-center justify-between shadow-sm">
                        <div>
                          <p className="text-sm font-bold text-slate-800">{r.name}</p>
                          <p className="text-[10px] text-slate-400 font-bold uppercase">
                            {missions.filter(m => m.regional_id === r.id).length} Missões
                          </p>
                        </div>
                        <div className="flex gap-2">
                          <button 
                            onClick={() => { setEditingRegionalId(r.id); setNewRegionalName(r.name); }}
                            className="p-1 text-slate-300 hover:text-orange-500 transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button 
                            onClick={() => handleDeleteRegional(r.id)}
                            className="p-1 text-slate-300 hover:text-red-500 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {isAdmin && (
                <div className="pt-6 border-t border-slate-200">
                  <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest mb-4">Gestão de Ministérios</h3>
                  <form onSubmit={handleAddMinistry} className="flex gap-2 mb-4">
                    <input 
                      required 
                      type="text" 
                      placeholder="Novo Ministério" 
                      className="flex-1 px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm"
                      value={newMinistryName}
                      onChange={(e) => setNewMinistryName(e.target.value)}
                    />
                    <button 
                      type="submit" 
                      disabled={submittingMinistry}
                      className="bg-orange-500 text-white px-4 py-2 rounded-xl text-sm font-bold hover:bg-orange-600 disabled:opacity-50"
                    >
                      {submittingMinistry ? "..." : "Adicionar"}
                    </button>
                  </form>
                  <div className="grid grid-cols-2 gap-2">
                    {ministries.map(m => (
                      <div key={`ministry-list-${m.id}`} className="bg-slate-50 p-3 rounded-xl flex items-center justify-between group">
                        <span className="text-sm font-bold text-slate-600">{m.name}</span>
                        <button 
                          onClick={() => handleDeleteMinistry(m.id)}
                          className="text-slate-300 hover:text-red-500 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'perfil' && (
          <div className="animate-in fade-in slide-in-from-right-4 duration-500 space-y-8">
            <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm">
              <div className="flex items-center justify-between mb-8">
                <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
                  <UserIcon className="w-6 h-6 text-orange-500" /> Meu Perfil
                </h2>
              </div>
              <form onSubmit={handleSaveProfile} className="space-y-6">
                <div className="flex flex-col items-center mb-6">
                  <div className="relative group">
                    <div className="w-32 h-32 rounded-full bg-orange-100 overflow-hidden border-4 border-orange-50 mb-4 shadow-inner relative">
                      {(photoPreview || userProfile?.photo_url || user.user_metadata?.avatar_url) ? (
                        <img src={photoPreview || userProfile?.photo_url || user.user_metadata?.avatar_url} alt="Profile" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        <UserIcon className="w-full h-full p-6 text-orange-500" />
                      )}
                    </div>
                    <button 
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="absolute bottom-4 right-0 bg-orange-500 text-white p-3 rounded-full shadow-lg hover:bg-orange-600 transition-all border-4 border-white"
                    >
                      <Camera className="w-5 h-5" />
                    </button>
                    <input 
                      type="file" 
                      ref={fileInputRef} 
                      onChange={handlePhotoUpload} 
                      accept="image/*" 
                      className="hidden" 
                    />
                  </div>
                  <p className="text-sm font-bold text-slate-800">{userProfile?.display_name || user.user_metadata?.full_name || 'Evangelista'}</p>
                  <p className="text-xs text-slate-400">{user.email}</p>
                  {getGoogleData(user).hasGoogle && (getGoogleData(user).name || getGoogleData(user).photo) && (
                    <button type="button" onClick={handleUseGoogleProfile} className="sh-btn sh-btn-secondary mt-3">
                      Usar nome e foto da minha conta Google
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest ml-1">Nome Completo</label>
                    <input required type="text" className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-600" value={profileName} onChange={(e) => setProfileName(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest ml-1">Telefone / WhatsApp</label>
                    <input type="tel" className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-600" value={profilePhone} onChange={(e) => setProfilePhone(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest ml-1">Ministério</label>
                    <select 
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-600"
                      value={profileMinistry}
                      onChange={(e) => setProfileMinistry(e.target.value)}
                    >
                      <option value="">Selecione um Ministério</option>
                      {ministries.map(m => (
                        <option key={`profile-tab-ministry-${m.id}`} value={m.name}>{m.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest ml-1">Sua Missão</label>
                    <select 
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-600"
                      value={profileMissionId}
                      onChange={(e) => setProfileMissionId(e.target.value)}
                    >
                      <option value="">Selecione sua Missão</option>
                      {missions.map(m => (
                        <option key={`profile-tab-mission-${m.id}`} value={m.id}>{m.name}</option>
                      ))}
                    </select>
                    {!profileMissionId && (
                      <p className="text-[10px] text-red-500 font-bold mt-1">Você precisa selecionar uma missão para ter acesso ao aplicativo.</p>
                    )}
                  </div>
                </div>
                <div className="pt-4">
                  <button type="submit" disabled={savingProfile} className="w-full bg-orange-500 text-white font-bold py-4 rounded-xl shadow-lg hover:bg-orange-600 transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2">
                    {savingProfile ? (
                      <>
                        <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                        Salvando...
                      </>
                    ) : "Salvar Alterações"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
        {activeTab === 'adicionar-evangelizado' && (
          <div className="animate-in slide-in-from-right duration-300">
            <div className="flex items-center gap-4 mb-8">
              <button 
                onClick={() => setActiveTab('evangelizados')} 
                className="p-2 bg-white rounded-xl shadow-sm text-slate-400 hover:text-orange-500 transition-all"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <div>
                <h2 className="text-2xl font-bold text-slate-800">{editingContactId ? 'Editar Registro' : 'Novo Registro'}</h2>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">EvanSh</p>
              </div>
            </div>

            <div className="bg-white rounded-3xl shadow-sm border border-slate-100 p-6">
              <form onSubmit={handleSubmitContact} className="space-y-6">
                {duplicateError && (
                  <div className="bg-red-50 text-red-600 p-4 rounded-2xl text-sm font-bold border border-red-100 animate-in fade-in slide-in-from-top-2">
                    {duplicateError}
                  </div>
                )}
                
                <div className="space-y-4">
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Nome Completo *</label>
                    <input required type="text" className="w-full px-4 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-orange-500 outline-none transition-all" placeholder="Ex: João Silva" value={name} onChange={(e) => { setName(e.target.value); setDuplicateError(null); }} />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Telefone / WhatsApp</label>
                      <input type="tel" className="w-full px-4 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-orange-500 outline-none transition-all" placeholder="(00) 00000-0000" value={phone} onChange={(e) => { setPhone(e.target.value); setDuplicateError(null); }} />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Instagram</label>
                      <div className="relative">
                        <Instagram className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input type="text" className="w-full pl-10 pr-4 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-orange-500 outline-none transition-all" placeholder="@usuario" value={instagram} onChange={(e) => setInstagram(e.target.value)} />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Endereço</label>
                    <div className="relative">
                      <textarea className="w-full px-4 py-4 bg-slate-50 border border-slate-200 rounded-2xl resize-none pr-12 focus:ring-2 focus:ring-orange-500 outline-none transition-all" rows={2} placeholder="Rua, Número, Bairro..." value={address} onChange={(e) => setAddress(e.target.value)} />
                      <button 
                        type="button"
                        onClick={() => handleGeocode(address, setLocation)}
                        disabled={isGeocoding || !address.trim()}
                        className="absolute right-3 top-3 p-2 text-orange-500 hover:bg-orange-50 rounded-xl transition-all disabled:opacity-30"
                        title="Buscar no Mapa"
                      >
                        {isGeocoding ? <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-orange-500"></div> : <Search className="w-5 h-5" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Detalhes / Observações</label>
                    <textarea className="w-full px-4 py-4 bg-slate-50 border border-slate-200 rounded-2xl resize-none focus:ring-2 focus:ring-orange-500 outline-none transition-all" rows={3} placeholder="Descreva detalhes importantes..." value={details} onChange={(e) => setDetails(e.target.value)} />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Data da Evangelização *</label>
                      <input required type="date" className="w-full px-4 py-4 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-bold text-slate-600 focus:ring-2 focus:ring-orange-500 outline-none transition-all" value={evangelizedAt} onChange={(e) => setEvangelizedAt(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Status do Contato</label>
                      <select 
                        className="w-full px-4 py-4 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-bold text-slate-600 focus:ring-2 focus:ring-orange-500 outline-none transition-all"
                        value={status}
                        onChange={(e) => setStatus(e.target.value)}
                      >
                        <option value="Primeiro Contato">Primeiro Contato</option>
                        <option value="Á Contactar">Á Contactar</option>
                        <option value="Recusa de Contato">Recusa de Contato</option>
                      </select>
                    </div>
                  </div>

                  <div className="pt-2">
                    <button type="button" onClick={getCurrentLocation} disabled={gettingLocation} className={cn("w-full flex items-center justify-center gap-3 py-4 px-4 rounded-2xl font-bold transition-all", location ? "bg-green-50 text-green-600 border border-green-200" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>
                      {gettingLocation ? <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-slate-600"></div> : <Navigation className="w-5 h-5" />}
                      {location ? "Localização Capturada!" : "Capturar Localização Atual"}
                    </button>
                  </div>
                </div>

                <div className="flex gap-4 pt-4">
                  <button 
                    type="button" 
                    onClick={() => setActiveTab('evangelizados')} 
                    className="flex-1 py-4 font-bold text-slate-400 hover:text-slate-600 transition-colors"
                  >
                    Cancelar
                  </button>
                  <button type="submit" disabled={submittingContact} className="flex-[2] bg-orange-500 text-white font-bold py-4 rounded-2xl shadow-lg hover:bg-orange-600 disabled:opacity-50 transition-all active:scale-95 flex items-center justify-center gap-2">
                    {submittingContact ? (
                      <>
                        <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                        Salvando...
                      </>
                    ) : (editingContactId ? 'Salvar Alterações' : 'Salvar Registro')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
        {activeTab === 'criar-missao' && (isAdmin || isCoordinator) && (
          <div className="animate-in slide-in-from-right duration-300">
            <div className="flex items-center gap-4 mb-8">
              <button 
                onClick={() => { setActiveTab('missoes'); setEditingMissionId(null); setMissionName(''); setMissionDesc(''); setNewMissionInstagramUrl(''); }} 
                className="p-2 bg-white rounded-xl shadow-sm text-slate-400 hover:text-orange-500 transition-all"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <div>
                <h2 className="text-2xl font-bold text-slate-800">{editingMissionId ? 'Editar Missão' : 'Nova Missão'}</h2>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">EvanSh</p>
              </div>
            </div>

            <div className="bg-white rounded-3xl shadow-sm border border-slate-100 p-6">
              <form onSubmit={handleCreateMission} className="space-y-6">
                {missionError && (
                  <div className="bg-red-50 text-red-600 p-4 rounded-2xl text-sm font-bold border border-red-100 animate-in fade-in slide-in-from-top-2">
                    {missionError}
                  </div>
                )}
                
                <div className="space-y-4">
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Nome da Missão *</label>
                    <input required type="text" className="w-full px-4 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-orange-500 outline-none transition-all" placeholder="Ex: Missão Central" value={missionName} onChange={(e) => { setMissionName(e.target.value); setMissionError(null); }} />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Descrição</label>
                    <textarea className="w-full px-4 py-4 bg-slate-50 border border-slate-200 rounded-2xl resize-none focus:ring-2 focus:ring-orange-500 outline-none transition-all" rows={3} placeholder="Descreva o objetivo desta missão..." value={missionDesc} onChange={(e) => setMissionDesc(e.target.value)} />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Instagram (Link opcional)</label>
                    <div className="relative">
                      <Instagram className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input 
                        type="url" 
                        className="w-full pl-10 pr-4 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-orange-500 outline-none transition-all" 
                        placeholder="https://instagram.com/missao" 
                        value={newMissionInstagramUrl} 
                        onChange={(e) => setNewMissionInstagramUrl(e.target.value)} 
                      />
                    </div>
                  </div>

                  {isAdmin && (
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Regional Vinculada</label>
                      <select 
                        className="w-full px-4 py-4 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-bold text-slate-600 focus:ring-2 focus:ring-orange-500 outline-none transition-all"
                        value={missionRegionalId}
                        onChange={(e) => setMissionRegionalId(e.target.value)}
                      >
                        <option value="">Sem Regional</option>
                        {regionals.map(r => (
                          <option key={`mission-page-regional-${r.id}`} value={r.id}>{r.name}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {isCoordinator && !editingMissionId && (
                    <div className="p-4 bg-orange-50 rounded-2xl border border-orange-100">
                      <p className="text-[10px] text-orange-600 font-bold uppercase tracking-widest">Aviso</p>
                      <p className="text-xs text-orange-700 mt-1">Esta missão será vinculada automaticamente à sua Regional: <strong>{regionals.find(r => r.id === userProfile?.regional_id)?.name}</strong>.</p>
                    </div>
                  )}
                </div>

                <div className="flex gap-4 pt-4">
                  <button 
                    type="button" 
                    onClick={() => { setActiveTab('missoes'); setEditingMissionId(null); setMissionName(''); setMissionDesc(''); setNewMissionInstagramUrl(''); }} 
                    className="flex-1 py-4 font-bold text-slate-400 hover:text-slate-600 transition-colors"
                  >
                    Cancelar
                  </button>
                  <button type="submit" disabled={submittingMission} className="flex-[2] bg-orange-500 text-white font-bold py-4 rounded-2xl shadow-lg hover:bg-orange-600 disabled:opacity-50 transition-all active:scale-95 flex items-center justify-center gap-2">
                    {submittingMission ? (
                      <>
                        <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                        Processando...
                      </>
                    ) : (editingMissionId ? 'Salvar Alterações' : 'Criar Missão')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
        {activeTab === 'adicionar-estrategia' && (isAdmin || isCoordinator || isLeader) && (
          <div className="animate-in slide-in-from-right duration-300">
            <div className="flex items-center gap-4 mb-8">
              <button 
                onClick={() => { setActiveTab('mapa'); handleCancelEditPoint(); }} 
                className="p-2 bg-white rounded-xl shadow-sm text-slate-400 hover:text-orange-500 transition-all"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <div>
                <h2 className="text-2xl font-bold text-slate-800">{editingPointIndex !== null ? 'Editar Estratégia' : 'Nova Estratégia'}</h2>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Planejamento de Campo</p>
              </div>
            </div>

            <div className="bg-white rounded-3xl shadow-sm border border-slate-100 p-6">
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Rótulo da Ação</label>
                    <input 
                      type="text" 
                      placeholder="Ex: Ponto de Encontro"
                      className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-4 text-sm outline-none focus:ring-2 focus:ring-orange-500 transition-all"
                      value={newPointLabel}
                      onChange={(e) => setNewPointLabel(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Status</label>
                      <select 
                        className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-4 text-sm outline-none focus:ring-2 focus:ring-orange-500 font-bold text-slate-600 transition-all"
                        value={newPointStatus}
                        onChange={(e) => setNewPointStatus(e.target.value as any)}
                      >
                        <option value="A realizar">A realizar</option>
                        <option value="Realizado">Realizado</option>
                        <option value="Cancelado">Cancelado</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Tipo</label>
                      <select 
                        className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-4 text-sm outline-none focus:ring-2 focus:ring-orange-500 font-bold text-slate-600 transition-all"
                        value={newPointType}
                        onChange={(e) => setNewPointType(e.target.value as any)}
                      >
                        <option value="Especial">Especial</option>
                        <option value="Rotineira">Rotineira</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Data Início</label>
                    <input 
                      type="date" 
                      className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-4 text-sm outline-none focus:ring-2 focus:ring-orange-500 transition-all"
                      value={newPointDate}
                      onChange={(e) => setNewPointDate(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Horário Início</label>
                    <input 
                      type="time" 
                      className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-4 text-sm outline-none focus:ring-2 focus:ring-orange-500 transition-all"
                      value={newPointStartTime}
                      onChange={(e) => setNewPointStartTime(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Horário Fim</label>
                    <input 
                      type="time" 
                      className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-4 text-sm outline-none focus:ring-2 focus:ring-orange-500 transition-all"
                      value={newPointEndTime}
                      onChange={(e) => setNewPointEndTime(e.target.value)}
                    />
                  </div>
                </div>

                {newPointType === 'Rotineira' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Recorrência</label>
                      <select 
                        className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-4 text-sm outline-none focus:ring-2 focus:ring-orange-500 font-bold text-slate-600 transition-all"
                        value={newPointRecurrence}
                        onChange={(e) => setNewPointRecurrence(e.target.value as any)}
                      >
                        <option value="Nenhuma">Não repetir</option>
                        <option value="Semanal">Semanalmente</option>
                        <option value="Quinzenal">Quinzenalmente</option>
                        <option value="Mensal">Mensalmente</option>
                        <option value="Bimestral">Bimestralmente</option>
                        <option value="Semestral">Semestralmente</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Data Fim (Recorrência)</label>
                      <input 
                        type="date" 
                        className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-4 text-sm outline-none focus:ring-2 focus:ring-orange-500 transition-all"
                        value={newPointEndDate}
                        onChange={(e) => setNewPointEndDate(e.target.value)}
                        disabled={newPointRecurrence === 'Nenhuma'}
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Escalar Pessoas</label>
                    <div className="relative w-48">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                      <input 
                        type="text" 
                        placeholder="Pesquisar membros..."
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-3 py-2 text-xs outline-none focus:ring-2 focus:ring-orange-500 transition-all"
                        value={userSearchTerm}
                        onChange={(e) => setUserSearchTerm(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 p-4 bg-slate-50 border border-slate-200 rounded-2xl min-h-[60px] max-h-[180px] overflow-y-auto">
                    {allUsers
                      .filter(u => u.mission_id === (selectedMissionIdForMap || userProfile?.mission_id))
                      .filter(u => (u.display_name || '').toLowerCase().includes(userSearchTerm.toLowerCase()))
                      .map(u => (
                        <button 
                          key={`user-assign-${u.id}`} 
                          onClick={() => toggleAssignedUser(u.id)}
                          className={cn(
                            "px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 border",
                            newPointAssignedUsers.includes(u.id) 
                              ? "bg-orange-500 text-white border-orange-500 shadow-md" 
                              : "bg-white text-slate-500 border-slate-200 hover:border-orange-300"
                          )}
                        >
                          {newPointAssignedUsers.includes(u.id) && <Check className="w-3.5 h-3.5" />}
                          {u.display_name || 'Sem nome'}
                        </button>
                      ))}
                    {allUsers.filter(u => u.mission_id === (selectedMissionIdForMap || userProfile?.mission_id)).length === 0 && (
                      <p className="text-xs text-slate-400 italic py-2">Nenhum usuário filiado encontrado nesta missão.</p>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Localização (Endereço)</label>
                  <input 
                    type="text" 
                    placeholder="Rua, Número, Bairro, Cidade"
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-4 text-sm outline-none focus:ring-2 focus:ring-orange-500 transition-all"
                    value={newPointAddress}
                    onChange={(e) => setNewPointAddress(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Observações</label>
                  <textarea 
                    placeholder="Detalhes adicionais da ação..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-4 text-sm outline-none focus:ring-2 focus:ring-orange-500 min-h-[100px] resize-none transition-all"
                    value={newPointObservations}
                    onChange={(e) => setNewPointObservations(e.target.value)}
                  />
                </div>

                <div className="flex gap-4 pt-4">
                  <button 
                    onClick={() => { setActiveTab('mapa'); handleCancelEditPoint(); }}
                    className="flex-1 py-4 font-bold text-slate-400 hover:text-slate-600 transition-colors"
                  >
                    Cancelar
                  </button>
                  <button 
                    onClick={() => { handleAddStrategyPoint(); setActiveTab('mapa'); }}
                    disabled={isGeocoding || !newPointLabel || !newPointAddress}
                    className="flex-[2] bg-orange-500 text-white font-bold py-4 rounded-2xl shadow-lg hover:bg-orange-600 disabled:opacity-50 transition-all active:scale-95 flex items-center justify-center gap-2"
                  >
                    {isGeocoding ? <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div> : (editingPointIndex !== null ? 'Salvar Alterações' : 'Salvar na Estratégia')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
        {activeTab === 'notificacoes' && (
          <div className="animate-in slide-in-from-right duration-300">
            <div className="flex items-center gap-4 mb-8">
              <button 
                onClick={() => setActiveTab('evangelizados')} 
                className="p-2 bg-white rounded-xl shadow-sm text-slate-400 hover:text-orange-500 transition-all"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <div>
                <h2 className="text-2xl font-bold text-slate-800">Notificações</h2>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Avisos e Escalas</p>
              </div>
            </div>

            <div className="space-y-4">
              {'Notification' in window && (
                <div className="bg-white rounded-3xl shadow-sm border border-slate-100 p-5 flex items-center gap-4">
                  <div className={cn("w-10 h-10 rounded-2xl flex items-center justify-center shrink-0", notificationPermission === 'granted' ? "bg-green-100" : "bg-orange-100")}>
                    <Bell className={cn("w-5 h-5", notificationPermission === 'granted' ? "text-green-600" : "text-orange-600")} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="font-bold text-slate-800 text-sm">Notificações no aparelho</h4>
                    <p className="text-xs text-slate-500">
                      {notificationPermission === 'granted'
                        ? 'Ativadas neste aparelho.'
                        : notificationPermission === 'denied'
                          ? 'Bloqueadas. Libere nas configurações do navegador.'
                          : 'Receba os avisos de escala mesmo com o app fechado.'}
                    </p>
                  </div>
                  {notificationPermission !== 'granted' && (
                    <button
                      onClick={requestNotificationPermission}
                      className="shrink-0 bg-orange-500 text-white text-[10px] font-bold uppercase tracking-widest px-4 py-2.5 rounded-xl hover:bg-orange-600 transition-colors"
                    >
                      Ativar no Dispositivo
                    </button>
                  )}
                </div>
              )}
              {notifications.length === 0 ? (
                <div className="bg-white rounded-3xl shadow-sm border border-slate-100 p-12 text-center">
                  <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-6">
                    <Bell className="w-10 h-10 text-slate-200" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-800 mb-2">Tudo limpo por aqui!</h3>
                  <p className="text-slate-400">Você não tem nenhuma notificação no momento.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4">
                  {notifications.map((n, idx) => (
                    <div 
                      key={`notification-page-${n.id || `notif-${idx}-${n.created_at}`}`} 
                      className={cn(
                        "p-6 rounded-3xl border transition-all cursor-pointer bg-white",
                        n.read ? "border-slate-100 opacity-60" : "border-orange-100 shadow-sm ring-1 ring-orange-50"
                      )}
                      onClick={() => handleReadNotification(n.id)}
                    >
                      <div className="flex justify-between items-start mb-3">
                        <div className="flex items-center gap-3">
                          <div className={cn(
                            "w-10 h-10 rounded-2xl flex items-center justify-center",
                            n.read ? "bg-slate-100" : "bg-orange-100"
                          )}>
                            <Bell className={cn("w-5 h-5", n.read ? "text-slate-400" : "text-orange-600")} />
                          </div>
                          <div>
                            <h4 className="font-bold text-slate-800">{n.title}</h4>
                            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">
                              {safeFormat(new Date(n.created_at), "dd/MM/yyyy 'às' HH:mm")}
                            </span>
                          </div>
                        </div>
                        {!n.read && (
                          <span className="w-2.5 h-2.5 bg-orange-500 rounded-full"></span>
                        )}
                      </div>
                      <p className="text-sm text-slate-600 leading-relaxed ml-13">{n.body}</p>
                      {!n.read && (
                        <div className="mt-4 flex justify-end">
                          <button className="text-[10px] font-bold text-orange-600 uppercase tracking-widest flex items-center gap-1 hover:bg-orange-50 px-3 py-1.5 rounded-lg transition-colors">
                            <Check className="w-3 h-3" /> Marcar como lida
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
          </>
        )}
      </main>

      {/* Navigation Menu */}
      {user && !['adicionar-evangelizado', 'notificacoes'].includes(activeTab) && (
        <nav id="bottom-nav" className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 px-6 py-3 z-[2000] shadow-[0_-4px_20px_rgba(0,0,0,0.05)]">
          <div className="max-w-4xl mx-auto flex items-center justify-around">
            {(isAdmin || userProfile?.mission_id) && (
              <button 
                id="tab-evangelizados"
                onClick={() => setActiveTab('evangelizados')}
                className={cn(
                  "flex flex-col items-center gap-1 transition-all",
                  activeTab === 'evangelizados' ? "text-orange-500" : "text-slate-400"
                )}
              >
                <div className={cn("p-1 rounded-lg", activeTab === 'evangelizados' && "bg-orange-50")}>
                  <Users className="w-6 h-6" />
                </div>
                <span className="text-[10px] font-bold uppercase tracking-tighter">Evangelizados</span>
              </button>
            )}

            {user && (
              <button 
                id="tab-missoes"
                onClick={() => setActiveTab('missoes')}
                className={cn(
                  "flex flex-col items-center gap-1 transition-all",
                  activeTab === 'missoes' ? "text-orange-500" : "text-slate-400"
                )}
              >
                <div className={cn("p-1 rounded-lg", activeTab === 'missoes' && "bg-orange-50")}>
                  <Target className="w-6 h-6" />
                </div>
                <span className="text-[10px] font-bold uppercase tracking-tighter">Missões</span>
              </button>
            )}

            {(isAdmin || isCoordinator || (isLeader && userProfile?.mission_id)) && (
              <button 
                id="tab-gestao"
                onClick={() => setActiveTab('admin')}
                className={cn(
                  "flex flex-col items-center gap-1 transition-all",
                  activeTab === 'admin' ? "text-orange-500" : "text-slate-400"
                )}
              >
                <div className={cn("p-1 rounded-lg", activeTab === 'admin' && "bg-orange-50")}>
                  <Shield className="w-6 h-6" />
                </div>
                <span className="text-[10px] font-bold uppercase tracking-tighter">Gestão</span>
              </button>
            )}

            {isAdmin || isCoordinator || isLeader || userProfile?.mission_id ? (
              <button 
                id="tab-mapa"
                onClick={() => setActiveTab('mapa')}
                className={cn(
                  "flex flex-col items-center gap-1 transition-all",
                  activeTab === 'mapa' ? "text-orange-500" : "text-slate-400"
                )}
              >
                <div className={cn("p-1 rounded-lg", activeTab === 'mapa' && "bg-orange-50")}>
                  <MapIcon className="w-6 h-6" />
                </div>
                <span className="text-[10px] font-bold uppercase tracking-tighter">Mapa</span>
              </button>
            ) : null}

            <button 
              id="tab-perfil"
              onClick={() => {
                if (userProfile) {
                  setProfileName(userProfile.display_name || user.user_metadata?.full_name || user.email?.split('@')[0] || "");
                  setProfileMinistry(userProfile.ministry || "");
                  setProfilePhone(userProfile.phone || "");
                  setProfileMissionId(userProfile.mission_id || "");
                } else {
                  setProfileName(user.user_metadata?.full_name || user.email?.split('@')[0] || "");
                  setProfileMinistry("");
                  setProfilePhone("");
                  setProfileMissionId("");
                }
                setActiveTab('perfil');
              }}
              className={cn(
                "flex flex-col items-center gap-1 transition-all",
                activeTab === 'perfil' ? "text-orange-500" : "text-slate-400"
              )}
            >
              <div className={cn("p-1 rounded-lg", activeTab === 'perfil' && "bg-orange-50")}>
                <UserIcon className="w-6 h-6" />
              </div>
              <span className="text-[10px] font-bold uppercase tracking-tighter">Perfil</span>
            </button>
          </div>
        </nav>
      )}

      {/* Floating Add Button */}
      {activeTab === 'evangelizados' && selectedMissionId && (isAdmin || isCoordinator || isLeader || isMember) && (
        <button id="floating-add-button" onClick={() => { setEditingContactId(null); setName(''); setPhone(''); setInstagram(''); setAddress(''); setStatus('Primeiro Contato'); setEvangelizedAt(safeFormat(new Date(), 'yyyy-MM-dd')); setLocation(null); setActiveTab('adicionar-evangelizado'); }} className="fixed bottom-24 right-6 w-16 h-16 bg-orange-500 text-white rounded-full shadow-2xl flex items-center justify-center hover:bg-orange-600 transition-all hover:scale-110 active:scale-95 z-[1000]">
          <Plus className="w-10 h-10" />
        </button>
      )}

      {/* Modals */}
      <AnimatePresence>
        {contactToDelete && (
          <Modal
            open
            onClose={() => setContactToDelete(null)}
            title="Excluir Registro?"
            footer={<ModalActions onCancel={() => setContactToDelete(null)} onConfirm={() => handleDeleteContact(contactToDelete)} confirmLabel="Excluir" danger />}
          >
            <p className="text-slate-500">Esta ação não pode ser desfeita.</p>
          </Modal>
        )}

        {AttendanceModal()}

        {editingUserId && (
          <Modal
            open
            onClose={() => setEditingUserId(null)}
            title="Configurar Usuário"
            footer={<ModalActions onCancel={() => setEditingUserId(null)} onConfirm={() => handleUpdateUserDetails(editingUserId)} confirmLabel="Salvar" loading={isUpdatingUser} />}
          >
              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Função / Cargo</label>
                  <select 
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-600"
                    value={editUserRole}
                    onChange={(e) => setEditUserRole(e.target.value as any)}
                  >
                    {(['user','sector_coordinator','mission_coordinator','regional_coordinator','admin'] as Role[])
                      .filter(r => canAssignRole(userProfile?.role, r) || r === editUserRole)
                      .map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                  </select>
                </div>

                {isAdmin && (
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Função (rótulo do catálogo)</label>
                    <select
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-600"
                      value={editUserFuncao}
                      onChange={(e) => {
                        setEditUserFuncao(e.target.value);
                        const f = funcaoPorNome(e.target.value);
                        if (f && editUserRole !== 'admin') setEditUserRole(f.nivel); // nível sugerido pela função
                      }}
                    >
                      <option value="">Sem função</option>
                      {(['regional_coordinator','mission_coordinator','sector_coordinator','user'] as Role[]).map(n => (
                        <optgroup key={n} label={ROLE_LABEL[n]}>
                          {FUNCOES.filter(f => f.nivel === n).map(f => (
                            <option key={f.ordem} value={f.nome}>{f.nome}{f.area ? ` (${AREA_LABEL[f.area]})` : ''}</option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    <p className="text-[10px] text-slate-400 ml-1">A função é só um rótulo; o nível acima é o que concede acesso. Só admin altera função e área.</p>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Regional Vinculada</label>
                  <select 
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-600"
                    value={editUserRegionalId}
                    onChange={(e) => setEditUserRegionalId(e.target.value)}
                    disabled={!isAdmin && isCoordinator}
                  >
                    {isAdmin && <option value="">Sem Regional</option>}
                    {regionals
                      .filter(r => isAdmin || (isCoordinator && r.id === userProfile?.regional_id))
                      .map(r => (
                        <option key={`edit-user-regional-${r.id}`} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest ml-1">Missão Principal</label>
                  <select 
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-600"
                    value={editUserMissionId}
                    onChange={(e) => setEditUserMissionId(e.target.value)}
                  >
                    <option value="">Sem Missão</option>
                    {missions
                      .filter(m => isAdmin || (isCoordinator && m.regional_id === userProfile?.regional_id))
                      .map(m => (
                        <option key={`edit-user-mission-${m.id}`} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                </div>
              </div>
          </Modal>
        )}
      </AnimatePresence>
      </div>
    </ErrorBoundary>
  );
}
