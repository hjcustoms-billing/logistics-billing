-- 마감 여부 YES인 청구월에 작성된 매입계산서는 추가하거나 내용을 고칠 수 없다.
-- 청구 예정월·청구금액·원본 파일 경로처럼 매입 내용이 아닌 칸은 계속 저장할 수 있다.
create or replace function public.tg_purchase_invoices_closed_month_lock()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  new_month text := to_char(new.issue_date, 'YYYY-MM');
  old_month text;
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from billing_month_cutoffs c where c.billing_month = new_month and c.is_closed) then
      raise exception '마감된 청구월(%)의 매입계산서는 추가할 수 없습니다', new_month using errcode = 'P0001';
    end if;
    return new;
  end if;

  old_month := to_char(old.issue_date, 'YYYY-MM');
  if (
    new.supplier_name is distinct from old.supplier_name
    or new.supplier_business_no is distinct from old.supplier_business_no
    or new.issue_date is distinct from old.issue_date
    or new.item_name is distinct from old.item_name
    or new.supply_amount is distinct from old.supply_amount
    or new.vat_amount is distinct from old.vat_amount
    or new.total_amount is distinct from old.total_amount
    or new.approval_no is distinct from old.approval_no
    or new.matched_company_id is distinct from old.matched_company_id
    or new.shipper_id is distinct from old.shipper_id
    or new.owner_user_id is distinct from old.owner_user_id
  ) and exists (
    select 1 from billing_month_cutoffs c
    where c.is_closed and c.billing_month in (old_month, new_month)
  ) then
    raise exception '마감된 청구월의 매입계산서는 수정할 수 없습니다' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists t_purchase_invoices_closed_month_lock on public.purchase_invoices;
create trigger t_purchase_invoices_closed_month_lock
  before insert or update on public.purchase_invoices
  for each row execute function public.tg_purchase_invoices_closed_month_lock();
