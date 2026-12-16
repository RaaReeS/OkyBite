-- El proyecto pasa a llamarse OkyBite: el email con el código del admin usa el
-- nombre nuevo. Las migraciones anteriores ya están aplicadas y no se tocan.

create or replace function private.send_admin_email_code(recipient text, code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  provider text := private.admin_email_setting('admin_email_provider');
  sender text := private.admin_email_setting('admin_email_sender');
  subject text := 'Tu código de acceso a la administración de OkyBite';
  body text := format(
    'Tu código de verificación es %s. Caduca en 10 minutos. Si no has intentado entrar en la administración de OkyBite, cambia tu contraseña.',
    code);
begin
  if sender is null then
    raise exception 'el envío de códigos por email no está configurado' using errcode = 'SB503';
  end if;

  if provider = 'brevo' then
    if private.admin_email_setting('admin_email_api_key') is null then
      raise exception 'falta la clave de Brevo' using errcode = 'SB503';
    end if;
    perform net.http_post(
      url := 'https://api.brevo.com/v3/smtp/email',
      headers := jsonb_build_object(
        'api-key', private.admin_email_setting('admin_email_api_key'),
        'Content-Type', 'application/json',
        'Accept', 'application/json'),
      body := jsonb_build_object(
        'sender', jsonb_build_object('email', sender, 'name', 'OkyBite'),
        'to', jsonb_build_array(jsonb_build_object('email', recipient)),
        'subject', subject,
        'textContent', body)
    );
  elsif provider = 'mailpit' then
    perform net.http_post(
      url := private.admin_email_setting('admin_email_api_url'),
      headers := jsonb_build_object('Content-Type', 'application/json'),
      body := jsonb_build_object(
        'From', jsonb_build_object('Email', sender, 'Name', 'OkyBite'),
        'To', jsonb_build_array(jsonb_build_object('Email', recipient)),
        'Subject', subject,
        'Text', body)
    );
  else
    raise exception 'proveedor de email desconocido' using errcode = 'SB503';
  end if;
end;
$$;
