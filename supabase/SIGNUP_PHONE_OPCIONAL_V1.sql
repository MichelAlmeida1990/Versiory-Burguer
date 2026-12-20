-- Versiory Eats — corrige cadastro de cliente
-- Causa: customers.phone era NOT NULL, mas o signup coleta nome/e-mail/senha
-- e a trigger handle_new_customer grava apenas id/email/name. O INSERT
-- violava a constraint, abortava a transação do Auth e o site exibia
-- "Database error saving new user" para todo cliente novo.
-- Telefone é coletado no checkout, portanto é opcional no perfil.
-- Idempotente: pode rodar mais de uma vez.

BEGIN;

ALTER TABLE public.customers
  ALTER COLUMN phone DROP NOT NULL;

CREATE OR REPLACE FUNCTION public.handle_new_customer()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.customers (id, email, name, phone)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', NEW.email),
    NULLIF(NEW.raw_user_meta_data->>'phone', '')
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.customer_preferences (customer_id)
  VALUES (NEW.id)
  ON CONFLICT (customer_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_customer();

COMMIT;
