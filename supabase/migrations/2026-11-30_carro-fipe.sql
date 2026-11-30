-- Carro vinculado à tabela FIPE: guarda os códigos (marca, modelo, ano), o nome e o valor na hora de vincular
-- (base para mostrar quanto o carro valorizou ou desvalorizou). Tudo opcional: carro sem vínculo continua como está.
-- Para PROJETOS JÁ CRIADOS: Supabase → SQL Editor → New query → cole tudo → Run. Pode rodar mais de uma vez.
-- (Projetos novos já recebem isso pelo schema.sql.) Só adiciona colunas: não mexe em nenhum dado existente.
-- Os códigos vão para o caminho de uma URL no app, por isso o banco só aceita letras, números e hífen neles.
--
-- Conferir depois (só leitura): select count(*) as carros_com_fipe from public.cars where fipe_brand_id is not null;   -- 0 no começo

begin;

alter table public.cars
  add column if not exists fipe_brand_id text,
  add column if not exists fipe_model_id text,
  add column if not exists fipe_year_id text,
  add column if not exists fipe_label text,
  add column if not exists fipe_base_price numeric(12,2),
  add column if not exists fipe_base_month text;

alter table public.cars drop constraint if exists cars_fipe_all_or_none;
alter table public.cars drop constraint if exists cars_fipe_codes;
alter table public.cars drop constraint if exists cars_fipe_text_len;
alter table public.cars drop constraint if exists cars_fipe_price;
alter table public.cars add constraint cars_fipe_all_or_none check (
  (fipe_brand_id is null and fipe_model_id is null and fipe_year_id is null and fipe_label is null and fipe_base_price is null and fipe_base_month is null)
  or (fipe_brand_id is not null and fipe_model_id is not null and fipe_year_id is not null and fipe_label is not null and fipe_base_price is not null and fipe_base_month is not null));
alter table public.cars add constraint cars_fipe_codes check (
  fipe_brand_id ~ '^[0-9A-Za-z-]{1,20}$' and fipe_model_id ~ '^[0-9A-Za-z-]{1,20}$' and fipe_year_id ~ '^[0-9A-Za-z-]{1,20}$');
alter table public.cars add constraint cars_fipe_text_len check (char_length(fipe_label) <= 200 and char_length(fipe_base_month) <= 200);
alter table public.cars add constraint cars_fipe_price check (fipe_base_price >= 0);

commit;
