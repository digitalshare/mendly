
-- Appointments
CREATE TABLE public.appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  scheduled_for timestamptz,
  label text,
  status text NOT NULL DEFAULT 'upcoming',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.appointments TO authenticated;
GRANT ALL ON public.appointments TO service_role;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "appointments own all" ON public.appointments FOR ALL TO authenticated
  USING (auth.uid()::text = user_id) WITH CHECK (auth.uid()::text = user_id);
CREATE TRIGGER appointments_updated BEFORE UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Discussion items
CREATE TABLE public.discussion_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  appointment_id uuid REFERENCES public.appointments(id) ON DELETE CASCADE,
  label text NOT NULL,
  why text,
  source_memory_ref text,
  checked boolean NOT NULL DEFAULT false,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.discussion_items TO authenticated;
GRANT ALL ON public.discussion_items TO service_role;
ALTER TABLE public.discussion_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "discussion_items own all" ON public.discussion_items FOR ALL TO authenticated
  USING (auth.uid()::text = user_id) WITH CHECK (auth.uid()::text = user_id);
CREATE TRIGGER discussion_items_updated BEFORE UPDATE ON public.discussion_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE INDEX discussion_items_appt_idx ON public.discussion_items(appointment_id, position);

-- Plan traceability
ALTER TABLE public.plans
  ADD COLUMN IF NOT EXISTS source_case_id uuid,
  ADD COLUMN IF NOT EXISTS source_event_id uuid;
