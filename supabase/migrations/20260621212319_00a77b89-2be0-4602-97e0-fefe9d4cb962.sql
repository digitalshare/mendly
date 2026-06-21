
-- Drop the permissive "open *" policies and replace with per-user RLS scoped
-- to auth.uid()::text = user_id. Server-side code that writes across users
-- (the reminder runner, the ingestion agent) uses the service_role client,
-- which bypasses RLS by design.

DROP POLICY IF EXISTS "open cases" ON public.cases;
DROP POLICY IF EXISTS "open plans" ON public.plans;
DROP POLICY IF EXISTS "open scheduled_items" ON public.scheduled_items;
DROP POLICY IF EXISTS "open events" ON public.events;

-- cases
CREATE POLICY "cases select own" ON public.cases
  FOR SELECT TO authenticated USING (auth.uid()::text = user_id);
CREATE POLICY "cases insert own" ON public.cases
  FOR INSERT TO authenticated WITH CHECK (auth.uid()::text = user_id);
CREATE POLICY "cases update own" ON public.cases
  FOR UPDATE TO authenticated USING (auth.uid()::text = user_id) WITH CHECK (auth.uid()::text = user_id);
CREATE POLICY "cases delete own" ON public.cases
  FOR DELETE TO authenticated USING (auth.uid()::text = user_id);

-- plans
CREATE POLICY "plans select own" ON public.plans
  FOR SELECT TO authenticated USING (auth.uid()::text = user_id);
CREATE POLICY "plans insert own" ON public.plans
  FOR INSERT TO authenticated WITH CHECK (auth.uid()::text = user_id);
CREATE POLICY "plans update own" ON public.plans
  FOR UPDATE TO authenticated USING (auth.uid()::text = user_id) WITH CHECK (auth.uid()::text = user_id);
CREATE POLICY "plans delete own" ON public.plans
  FOR DELETE TO authenticated USING (auth.uid()::text = user_id);

-- scheduled_items
CREATE POLICY "items select own" ON public.scheduled_items
  FOR SELECT TO authenticated USING (auth.uid()::text = user_id);
CREATE POLICY "items insert own" ON public.scheduled_items
  FOR INSERT TO authenticated WITH CHECK (auth.uid()::text = user_id);
CREATE POLICY "items update own" ON public.scheduled_items
  FOR UPDATE TO authenticated USING (auth.uid()::text = user_id) WITH CHECK (auth.uid()::text = user_id);
CREATE POLICY "items delete own" ON public.scheduled_items
  FOR DELETE TO authenticated USING (auth.uid()::text = user_id);

-- events
CREATE POLICY "events select own" ON public.events
  FOR SELECT TO authenticated USING (auth.uid()::text = user_id);
CREATE POLICY "events insert own" ON public.events
  FOR INSERT TO authenticated WITH CHECK (auth.uid()::text = user_id);
-- events are append-only; no UPDATE/DELETE policies for authenticated.
