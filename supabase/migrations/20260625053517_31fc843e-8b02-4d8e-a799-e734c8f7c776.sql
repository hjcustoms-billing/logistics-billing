
-- enums
CREATE TYPE public.company_type AS ENUM ('shipper','logistics','transport','warehouse','forwarder');
CREATE TYPE public.payment_type AS ENUM ('direct','virtual_account');
CREATE TYPE public.billing_status AS ENUM ('draft','review','pending_payment','paid');
CREATE TYPE public.cost_category AS ENUM ('transport','warehouse','forwarding','customs','other');

-- updated_at helper
CREATE OR REPLACE FUNCTION public.tg_set_updated_at() RETURNS trigger AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$ LANGUAGE plpgsql SET search_path = public;

-- companies
CREATE TABLE public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  business_no text,
  type public.company_type NOT NULL,
  contact_person text,
  contact_phone text,
  contact_email text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.companies TO authenticated;
GRANT ALL ON public.companies TO service_role;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth all" ON public.companies FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE TRIGGER t_companies_u BEFORE UPDATE ON public.companies FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- bank_accounts
CREATE TABLE public.bank_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  payee_name text NOT NULL,
  bank_name text NOT NULL,
  account_number text NOT NULL,
  account_holder text NOT NULL,
  payment_type public.payment_type NOT NULL DEFAULT 'direct',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bank_accounts TO authenticated;
GRANT ALL ON public.bank_accounts TO service_role;
ALTER TABLE public.bank_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth all" ON public.bank_accounts FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE TRIGGER t_bank_accounts_u BEFORE UPDATE ON public.bank_accounts FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- purchase_invoices (매입 세금계산서)
CREATE TABLE public.purchase_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_name text NOT NULL,
  supplier_business_no text,
  issue_date date NOT NULL,
  item_name text,
  supply_amount numeric(14,2) NOT NULL DEFAULT 0,
  vat_amount numeric(14,2) NOT NULL DEFAULT 0,
  total_amount numeric(14,2) NOT NULL DEFAULT 0,
  source_file_url text,
  ocr_raw jsonb,
  matched_company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_invoices TO authenticated;
GRANT ALL ON public.purchase_invoices TO service_role;
ALTER TABLE public.purchase_invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth all" ON public.purchase_invoices FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE TRIGGER t_purchase_invoices_u BEFORE UPDATE ON public.purchase_invoices FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- billings (물류비용청구서)
CREATE TABLE public.billings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  billing_month text NOT NULL, -- yyyy-mm
  issue_date date NOT NULL DEFAULT current_date,
  owner_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  manager_name text,
  shipper_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  status public.billing_status NOT NULL DEFAULT 'draft',
  memo text,
  total_supply numeric(14,2) NOT NULL DEFAULT 0,
  total_vat numeric(14,2) NOT NULL DEFAULT 0,
  total_amount numeric(14,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.billings TO authenticated;
GRANT ALL ON public.billings TO service_role;
ALTER TABLE public.billings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth all" ON public.billings FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE TRIGGER t_billings_u BEFORE UPDATE ON public.billings FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- billing_items
CREATE TABLE public.billing_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  billing_id uuid NOT NULL REFERENCES public.billings(id) ON DELETE CASCADE,
  supplier_id uuid REFERENCES public.companies(id) ON DELETE SET NULL,
  category public.cost_category NOT NULL DEFAULT 'transport',
  description text,
  supply_amount numeric(14,2) NOT NULL DEFAULT 0,
  vat_amount numeric(14,2) NOT NULL DEFAULT 0,
  total_amount numeric(14,2) NOT NULL DEFAULT 0,
  payee_account_id uuid REFERENCES public.bank_accounts(id) ON DELETE SET NULL,
  payment_type public.payment_type NOT NULL DEFAULT 'direct',
  purchase_invoice_id uuid REFERENCES public.purchase_invoices(id) ON DELETE SET NULL,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.billing_items TO authenticated;
GRANT ALL ON public.billing_items TO service_role;
ALTER TABLE public.billing_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth all" ON public.billing_items FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE TRIGGER t_billing_items_u BEFORE UPDATE ON public.billing_items FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

CREATE INDEX ON public.billing_items(billing_id);
CREATE INDEX ON public.bank_accounts(company_id);
CREATE INDEX ON public.billings(billing_month);
