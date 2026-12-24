-- Chỉ API phía máy chủ ghi dữ liệu. Góp ý thuộc về người gửi, trả lời đánh giá được công khai.
BEGIN;
CREATE TABLE public.feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  schedule_id text REFERENCES public.schedules(id) ON DELETE SET NULL,
  subject text NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 1 AND 150),
  message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 1 AND 2000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','processing','resolved')),
  reply text CHECK (char_length(reply) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX feedback_user_date ON public.feedback(user_id, created_at DESC);
CREATE INDEX feedback_status_date ON public.feedback(status, created_at DESC);
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.feedback FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.feedback TO authenticated;
CREATE POLICY feedback_owner_read ON public.feedback FOR SELECT TO authenticated USING (auth.uid() = user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.feedback TO service_role;

CREATE TABLE public.review_replies (
  review_id uuid PRIMARY KEY REFERENCES public.reviews(id) ON DELETE CASCADE,
  reply text NOT NULL CHECK (char_length(btrim(reply)) BETWEEN 1 AND 2000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.review_replies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.review_replies FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.review_replies TO anon, authenticated;
CREATE POLICY review_replies_read ON public.review_replies FOR SELECT TO anon, authenticated USING (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.review_replies TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
