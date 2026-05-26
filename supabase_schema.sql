-- SCRIPT SQL PARA CONFIGURAR SUPABASE (EVANGELIZAÇÃO SHALOM)
-- Copie e cole no SQL Editor do Supabase e clique em RUN

-- 1. Habilitar extensão UUID
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- RECARREGAR SCHEMA (IMPORTANTE: execute isso se encontrar erro de coluna não encontrada)
-- NOTIFY pgrst, 'reload schema';

-- 2. Tabela de Regionais
CREATE TABLE IF NOT EXISTS public.regionals (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
    created_by UUID -- Referência ao ID do usuário auth
);

-- 3. Tabela de Ministérios
CREATE TABLE IF NOT EXISTS public.ministries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
    created_by UUID
);

-- 4. Tabela de Usuários (Perfil Público/Gestão)
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY, -- Deve ser o mesmo ID do auth.users
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    role TEXT DEFAULT 'membro', -- admin, coordenador, lider, membro
    regional_id UUID REFERENCES public.regionals(id) ON DELETE SET NULL,
    ministry_id UUID REFERENCES public.ministries(id) ON DELETE SET NULL,
    mission_id UUID, -- Será vinculado a missions
    phone TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- 5. Tabela de Missões
CREATE TABLE IF NOT EXISTS public.missions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    description TEXT,
    regional_id UUID REFERENCES public.regionals(id) ON DELETE CASCADE,
    instagram_url TEXT,
    strategy_points JSONB DEFAULT '[]'::jsonb,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
    created_by UUID REFERENCES public.users(id)
);

-- 6. Garantir que as colunas existem (caso as tabelas já existam sem elas)
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name='missions' AND column_name='created_by') THEN
        ALTER TABLE public.missions ADD COLUMN created_by UUID REFERENCES public.users(id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name='missions' AND column_name='description') THEN
        ALTER TABLE public.missions ADD COLUMN description TEXT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name='regionals' AND column_name='created_by') THEN
        ALTER TABLE public.regionals ADD COLUMN created_by UUID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name='ministries' AND column_name='created_by') THEN
        ALTER TABLE public.ministries ADD COLUMN created_by UUID;
    END IF;
END $$;

-- 7. Adicionar FK de missions em users
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE table_schema = 'public' AND constraint_name='fk_user_mission') THEN
        ALTER TABLE public.users ADD CONSTRAINT fk_user_mission FOREIGN KEY (mission_id) REFERENCES public.missions(id) ON DELETE SET NULL;
    END IF;
END $$;

-- 8. Tabela de Contatos (Evangelizados)
CREATE TABLE IF NOT EXISTS public.contacts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    phone TEXT,
    email TEXT,
    observation TEXT,
    status TEXT DEFAULT 'novo', -- novo, acompanhamento, engajado, perdido
    mission_id UUID REFERENCES public.missions(id) ON DELETE CASCADE,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    address TEXT,
    created_by UUID REFERENCES public.users(id),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- 9. Tabela de Notificações
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- 10. Políticas de Segurança (RLS)
ALTER TABLE public.regionals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ministries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- 11. Remover e Recriar Políticas Simplificadas
DROP POLICY IF EXISTS "Allow all for authenticated" ON public.regionals;
DROP POLICY IF EXISTS "Allow all for authenticated" ON public.ministries;
DROP POLICY IF EXISTS "Allow all for authenticated" ON public.users;
DROP POLICY IF EXISTS "Allow all for authenticated" ON public.missions;
DROP POLICY IF EXISTS "Allow all for authenticated" ON public.contacts;
DROP POLICY IF EXISTS "Allow all for authenticated" ON public.notifications;

CREATE POLICY "Allow all for authenticated" ON public.regionals FOR ALL USING (auth.role() = 'authenticated');
CREATE POLICY "Allow all for authenticated" ON public.ministries FOR ALL USING (auth.role() = 'authenticated');
CREATE POLICY "Allow all for authenticated" ON public.users FOR ALL USING (auth.role() = 'authenticated');
CREATE POLICY "Allow all for authenticated" ON public.missions FOR ALL USING (auth.role() = 'authenticated');
CREATE POLICY "Allow all for authenticated" ON public.contacts FOR ALL USING (auth.role() = 'authenticated');
CREATE POLICY "Allow all for authenticated" ON public.notifications FOR ALL USING (auth.role() = 'authenticated');
