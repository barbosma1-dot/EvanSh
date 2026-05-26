/// <reference types="vite/client" />
import { createClient } from '@supabase/supabase-js';

let supabaseInstance: any = null;

const isValidConfig = (url: any, key: any) => {
  const isValidUrl = url && typeof url === 'string' && url.length > 0 && url !== 'undefined' && url !== 'null' && url.startsWith('http');
  const isValidKey = key && typeof key === 'string' && key.length > 0 && key !== 'undefined' && key !== 'null';
  
  // Also check for common placeholder strings
  const isPlaceholder = (val: string) => val.includes('YOUR_SUPABASE') || val.includes('placeholder');
  
  return isValidUrl && isValidKey && !isPlaceholder(url) && !isPlaceholder(key);
};

// Return a dummy object that only throws when a function is CALLED
const throwSupabaseError = (path: string) => {
  throw new Error(`Supabase ${path} was called but Supabase is not configured or is in Demo Mode. Please check your VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY environment variables.`);
};

const createDummyProxy = (path: string): any => {
  // Use a function as the target so typeof proxy === 'function' if needed, 
  // but primarily we want it to be callable.
  const dummy = () => throwSupabaseError(path);
  return new Proxy(dummy, {
    get: (_, prop) => {
      if (prop === 'then') return undefined; // Avoid being treated as a Promise
      return createDummyProxy(`${path}.${String(prop)}`);
    },
    apply: () => {
      throwSupabaseError(path);
    }
  });
};

const getSupabase = () => {
  let supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  let supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

  if (supabaseInstance) return supabaseInstance;

  // Deep Sanitize URL and Key
  if (supabaseUrl && typeof supabaseUrl === 'string') {
    supabaseUrl = supabaseUrl.trim()
      .replace(/["']/g, '') // Remove possible quotes
      .replace(/\/rest\/v1\/?$/, '') 
      .replace(/\/$/, '');
  }
  
  if (supabaseAnonKey && typeof supabaseAnonKey === 'string') {
    supabaseAnonKey = supabaseAnonKey.trim().replace(/["']/g, ''); // Remove possible quotes
  }

  if (!isValidConfig(supabaseUrl, supabaseAnonKey)) {
    console.warn("EvanSh: Supabase config is incomplete or invalid in this context.");
    // Return a dummy object that only throws when a function is CALLED
    const throwSupabaseError = (path: string) => {
      console.warn(`Supabase ${path} was called but Supabase is not configured. Please check your environment variables.`);
    };

    const createDummyProxy = (path: string): any => {
      const dummy = () => {
        throwSupabaseError(path);
        // Return a dummy object that can be destructured without crashing
        return { data: { subscription: { unsubscribe: () => {} } }, error: null };
      };
      return new Proxy(dummy, {
        get: (_, prop) => {
          if (prop === 'then') return undefined;
          return createDummyProxy(`${path}.${String(prop)}`);
        },
        apply: (target, thisArg, argumentsList) => {
          return target();
        }
      });
    };

    return createDummyProxy('supabase');
  }

  try {
    supabaseInstance = createClient(supabaseUrl, supabaseAnonKey);
    return supabaseInstance;
  } catch (error) {
    console.error('Failed to create Supabase client:', error);
    return null;
  }
};

// Use a proxy to lazy-initialize the supabase client and prevent crashes on startup
export const supabase = new Proxy({} as any, {
  get: (target, prop) => {
    const client = getSupabase();
    if (!client) return undefined;
    const value = client[prop];
    return typeof value === 'function' ? value.bind(client) : value;
  }
});

// Auth functions
export const auth = {
  async signUp(email: string, pass: string, name: string) {
    const client = getSupabase();
    const { data, error } = await client.auth.signUp({
      email,
      password: pass,
      options: {
        data: {
          full_name: name
        }
      }
    });
    if (error) throw error;
    return data;
  },

  async signIn(email: string, pass: string) {
    const client = getSupabase();
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password: pass
    });
    if (error) throw error;
    return data;
  },
  
  async signOut() {
    const client = getSupabase();
    const { error } = await client.auth.signOut();
    if (error) throw error;
  },
  
  async onAuthStateChange(callback: (event: string, session: any) => void) {
    const client = getSupabase();
    if (!client || !client.auth) return { data: { subscription: { unsubscribe: () => {} } } };
    return client.auth.onAuthStateChange(callback);
  }
};

// Database helper functions for common operations
export const db = {
  // Contacts
  async getContacts(mission_id: string) {
    const client = getSupabase();
    const { data, error } = await client
      .from('contacts')
      .select('*')
      .eq('mission_id', mission_id)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data;
  },
  
  async addContact(contact: any) {
    const client = getSupabase();
    const { data, error } = await client
      .from('contacts')
      .insert([contact])
      .select();
    if (error) throw error;
    return data[0];
  },
  
  async updateContact(id: string, updates: any) {
    const client = getSupabase();
    const { data, error } = await client
      .from('contacts')
      .update(updates)
      .eq('id', id)
      .select();
    if (error) throw error;
    return data[0];
  },
  
  async deleteContact(id: string) {
    const client = getSupabase();
    const { error } = await client
      .from('contacts')
      .delete()
      .eq('id', id);
    if (error) throw error;
  },

  // Missions
  async getMissions() {
    const client = getSupabase();
    const { data, error } = await client
      .from('missions')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data;
  },

  async addMission(mission: any) {
    const client = getSupabase();
    const { data, error } = await client
      .from('missions')
      .insert([mission])
      .select();
    if (error) throw error;
    return data[0];
  },

  async updateMission(id: string, updates: any) {
    const client = getSupabase();
    const { data, error } = await client
      .from('missions')
      .update(updates)
      .eq('id', id)
      .select();
    if (error) throw error;
    return data[0];
  },

  // Users
  async getUserProfile(userId: string) {
    const client = getSupabase();
    const { data, error } = await client
      .from('users')
      .select('*')
      .eq('id', userId)
      .single();
    if (error && error.code !== 'PGRST116') throw error; // PGRST116 is 'no rows returned'
    return data;
  },

  async upsertUserProfile(profile: any) {
    const client = getSupabase();
    const { data, error } = await client
      .from('users')
      .upsert(profile)
      .select();
    if (error) throw error;
    return data[0];
  },
  
  // Ministries
  async getMinistries() {
    const client = getSupabase();
    const { data, error } = await client
      .from('ministries')
      .select('*')
      .order('name');
    if (error) throw error;
    return data;
  },
  
  async addMinistry(ministry: any) {
    const client = getSupabase();
    const { data, error } = await client
      .from('ministries')
      .insert([ministry])
      .select();
    if (error) throw error;
    return data[0];
  },

  // Regionals
  async getRegionals() {
    const client = getSupabase();
    const { data, error } = await client
      .from('regionals')
      .select('*')
      .order('name');
    if (error) throw error;
    return data;
  },

  async addRegional(regional: any) {
    const client = getSupabase();
    const { data, error } = await client
      .from('regionals')
      .insert([regional])
      .select();
    if (error) throw error;
    return data[0];
  },

  async updateRegional(id: string, updates: any) {
    const client = getSupabase();
    const { data, error } = await client
      .from('regionals')
      .update(updates)
      .eq('id', id)
      .select();
    if (error) throw error;
    return data[0];
  },

  // Notifications
  async getNotifications(user_id: string) {
    const client = getSupabase();
    const { data, error } = await client
      .from('notifications')
      .select('*')
      .eq('user_id', user_id)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data;
  },

  async markNotificationRead(id: string) {
    const client = getSupabase();
    const { error } = await client
      .from('notifications')
      .update({ read: true })
      .eq('id', id);
    if (error) throw error;
  }
};
