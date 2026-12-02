-- Demo / no-login mode: allow anonymous (unauthenticated) API access.
-- Safe for local development only. Re-enable auth + remove these policies for production.

GRANT SELECT, INSERT, UPDATE, DELETE ON public.companies TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bank_accounts TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_invoices TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.billings TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.billing_items TO anon;

CREATE POLICY "anon all" ON public.companies FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "anon all" ON public.bank_accounts FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "anon all" ON public.purchase_invoices FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "anon all" ON public.billings FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "anon all" ON public.billing_items FOR ALL TO anon USING (true) WITH CHECK (true);
