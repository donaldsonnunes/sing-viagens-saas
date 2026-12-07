-- v3.6.0: RBAC de Usuários Administradores com Perfis e Módulos (crm, gerenciamento, operacao)

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS admin_profile text NOT NULL DEFAULT 'CUSTOMER',
  ADD COLUMN IF NOT EXISTS admin_modules jsonb NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'users_admin_profile_check'
      AND conrelid = 'public.users'::regclass
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT users_admin_profile_check
      CHECK (
        admin_profile IN (
          'CUSTOMER',
          'SUPER_ADMIN',
          'GERENTE',
          'OPERADOR',
          'ATENDENTE_CRM',
          'PERSONALIZADO'
        )
      );
  END IF;
END $$;

-- Garante que administradores já existentes recebam acesso SUPER_ADMIN completo
UPDATE public.users
SET
  admin_profile = 'SUPER_ADMIN',
  admin_modules = '["crm","gerenciamento","operacao"]'::jsonb
WHERE role = 'ADMIN'
  AND (admin_profile = 'CUSTOMER' OR admin_modules = '[]'::jsonb);

CREATE INDEX IF NOT EXISTS idx_users_admin_profile
  ON public.users (admin_profile)
  WHERE admin_profile <> 'CUSTOMER';
