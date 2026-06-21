
CREATE POLICY "users insert own notifications" ON public.notifications
  FOR INSERT TO authenticated WITH CHECK (auth.uid()::text = user_id);
