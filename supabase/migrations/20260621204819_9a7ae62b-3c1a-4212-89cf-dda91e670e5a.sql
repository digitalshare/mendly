
-- cases
CREATE TABLE public.cases (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cases TO anon, authenticated;
GRANT ALL ON public.cases TO service_role;
ALTER TABLE public.cases ENABLE ROW LEVEL SECURITY;
CREATE POLICY "open cases" ON public.cases FOR ALL USING (true) WITH CHECK (true);

-- plans
CREATE TABLE public.plans (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  case_id UUID NOT NULL REFERENCES public.cases(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  restrictions JSONB NOT NULL DEFAULT '[]'::jsonb,
  medications JSONB NOT NULL DEFAULT '[]'::jsonb,
  exercises JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.plans TO anon, authenticated;
GRANT ALL ON public.plans TO service_role;
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY "open plans" ON public.plans FOR ALL USING (true) WITH CHECK (true);

-- scheduled_items
CREATE TABLE public.scheduled_items (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  plan_id UUID NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL, -- 'medication' | 'exercise' | 'checkin' | 'restriction_reminder'
  label TEXT NOT NULL,
  details TEXT,
  due_at TIMESTAMPTZ NOT NULL,
  recurrence TEXT, -- cron-like e.g. 'daily', 'every_12h', 'once'
  recurrence_seconds INTEGER, -- seconds between repeats; null = one-shot
  last_sent_at TIMESTAMPTZ,
  channel TEXT NOT NULL DEFAULT 'email',
  recipient TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX scheduled_items_due_idx ON public.scheduled_items(due_at) WHERE active = true;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scheduled_items TO anon, authenticated;
GRANT ALL ON public.scheduled_items TO service_role;
ALTER TABLE public.scheduled_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "open scheduled_items" ON public.scheduled_items FOR ALL USING (true) WITH CHECK (true);

-- events (append-only audit log)
CREATE TABLE public.events (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id TEXT,
  case_id UUID,
  kind TEXT NOT NULL, -- 'tool_call' | 'email_sent' | 'checkin' | 'agent_error' | 'reminder_due'
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX events_created_idx ON public.events(created_at DESC);
GRANT SELECT, INSERT ON public.events TO anon, authenticated;
GRANT ALL ON public.events TO service_role;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "open events" ON public.events FOR ALL USING (true) WITH CHECK (true);

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$
LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER cases_updated BEFORE UPDATE ON public.cases FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER plans_updated BEFORE UPDATE ON public.plans FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER scheduled_items_updated BEFORE UPDATE ON public.scheduled_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
