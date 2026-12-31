import csv
import io
import re
import hashlib
from datetime import datetime, date
from typing import Dict, Any, List, Tuple, Set, Optional
from sqlalchemy.orm import Session, selectinload
from sqlalchemy import func, distinct

import models
from cache_utils import consolidated_cache

_accounts_synced: bool = False


def invalidate_consolidated_cache() -> None:
    """Clear all cached consolidated trees, statements, summaries, and family sync feeds."""
    global _accounts_synced
    _accounts_synced = False
    consolidated_cache.invalidate()
    from cache_utils import entity_cache
    entity_cache.invalidate()


def ensure_accounts_synced(db: Session) -> None:
    """Sync chart of accounts once per process/mutation instead of on every GET."""
    global _accounts_synced
    if not _accounts_synced:
        sync_consolidated_accounts(db)
        _accounts_synced = True

# ═══════════════════════════════════════════════════════════════════════════
# DEFAULT DICTIONARIES & HEURISTICS (Used as baseline seeds / fallbacks)
# All user changes are saved dynamically to database (models.ConsolidatedAccount)
# ═══════════════════════════════════════════════════════════════════════════

DEFAULT_GUJARATI_MAP: Dict[str, str] = {
    'ASSETS': 'કુલ સંપત્તિ',
    'EXPENSES': 'કુલ ખર્ચાઓ',
    'INCOME': 'કુલ આવક',
    'LIABILITIES': 'કુલ દેવું & લોન',
    'CAPITAL ACC': 'મૂડી ખાતું',
    'CAP. OLD-MONEY 24-25': 'જૂની મૂડી ૨૦૨૪-૨૫',
    'CASHBOOK': 'રોકડ સિલક',
    'BHEGA': 'સંયુક્ત ઘરખર્ચ',
    'BIG': 'મોટા ઘરખર્ચ (મકાન/પ્રસંગ)',
    'MONTHLY': 'નિયમિત માસિક ઘરખર્ચ',
    'SMALL': 'પરચૂરણ રોજિંદો ઘરખર્ચ',
    'MEDICAL': 'મેડિકલ & દવાઓ',
    'SCHOOL & EDUCATION': 'શિક્ષણ & સ્કૂલ ફી',
    'INTREST & EMIS': 'વ્યાજ & લોન EMI',
    'CAR & BIKE': 'વાહન ખર્ચ (પેટ્રોલ/રીપેરીંગ)',
    'TRAVEL': 'પ્રવાસ અને ટૂર ખર્ચ',
    'MOBILE & RECHARGE': 'મોબાઈલ રિચાર્જ',
    'INSURANSE': 'મેડિક્લેમ ઇન્સ્યોરન્સ',
    'DAIMOND KG': 'કેયુર જેમ્સ હીરા વેપાર',
    'DAIMOND- C & M CO.': 'ડાયમંડ C & M Co.',
    'LOOMS': 'લૂમ્સ ખાતાની આવક',
    'OTHER INCOME': 'અન્ય આવક (ભાડું/પગાર)',
    'RENT': 'ભાડું આવક',
    'UCHINA LIDHELA': 'ઉછીના લીધેલા',
    'UCHINA APELA': 'ઉછીના આપેલા',
    'VALLBHBHAI N.': 'વલ્લભભાઈ એન. લોન',
    'BHARATBHAI GARAGE': 'ભારતભાઈ ગેરેજ લોન',
    'GOLDLOAN': 'ગોલ્ડ લોન',
    'DADA': 'દાદા ખાતે લોન',
    'DEVANA CM CO.': 'દેવાના CM CO.',
    'EMBRO-PRISHA FAB': 'પ્રિશા ફેબ એમ્બ્રોઈડરી આવક',
    'M.J & J.T': 'M.J & J.T ટ્રેડિંગ આવક',
    'EMBRO-HARDIK/RAVI-INVEST XX': 'એમ્બ્રોઈડરી રોકાણ (હાર્દિક/રવિ)',
    'EMBRO-AKASH/MAYANK-INVEST PF': 'એમ્બ્રોઈડરી રોકાણ (આકાશ/મયંક)',
}

DEFAULT_STREAM_KEYWORDS: Dict[str, str] = {
    'LOOMS': 'લૂમ્સ (LOOMS)',
    'EMBRO': 'પ્રિશા ફેબ / એમ્બ્રોઈડરી',
    'PRISHA': 'પ્રિશા ફેબ / એમ્બ્રોઈડરી',
    'DAIMOND': 'કેયુર જેમ્સ (હીરા વેપાર)',
    'DIAMOND': 'કેયુર જેમ્સ (હીરા વેપાર)',
    'M.J': 'M.J & J.T ટ્રેડિંગ',
    'J.T': 'M.J & J.T ટ્રેડિંગ',
    'UCHINA': 'લોન & ઉછીના',
    'LOAN': 'લોન & ઉછીના',
    'CAPITAL': 'મૂડી & રોકાણ',
    'INVEST': 'મૂડી & રોકાણ',
    'BHEGA': 'સંયુક્ત ઘરખર્ચ',
}

def infer_root_type(full_name: str) -> str:
    """Dynamically determine account category without hardcoded lists."""
    parts = full_name.split(':')
    root = parts[0].strip().upper()
    if 'ASSET' in root or 'CASH' in root or 'BANK' in root or 'OLD-MONEY' in root:
        return 'ASSET'
    elif 'LIABILIT' in root or 'LOAN' in root or 'DEBT' in root or 'PAYABLE' in root:
        return 'LIABILITY'
    elif 'EQUITY' in root or 'CAPITAL' in root:
        return 'EQUITY'
    elif 'INCOME' in root or 'REVENUE' in root or 'SALES' in root:
        return 'INCOME'
    elif 'EXPENSE' in root or 'COST' in root or 'PURCHASE' in root:
        return 'EXPENSE'
    return 'ASSET'

def infer_business_stream(full_name: str) -> str:
    """Dynamically deduce business stream from account path."""
    upper = full_name.upper()
    for kw, label in DEFAULT_STREAM_KEYWORDS.items():
        if kw in upper:
            return label
    parts = [p.strip() for p in full_name.split(':') if p.strip()]
    if len(parts) > 1:
        return parts[1]
    return "અન્ય વ્યવસાય / આવક"

def sync_consolidated_accounts(db: Session) -> int:
    """
    100% Dynamic Account Synchronizer:
    Scans all database splits and transactions, discovers any new or modified accounts,
    builds parent-child links, and registers them in models.ConsolidatedAccount.
    User-defined customizations (custom labels, order) are strictly preserved!
    """
    accounts_set: Set[str] = set()

    # Discover all accounts from splits
    for (acc_name,) in db.query(models.ConsolidatedSplit.account_name).distinct():
        if acc_name and acc_name.strip():
            accounts_set.add(acc_name.strip())

    # Discover all primary accounts
    for (p_name,) in db.query(models.ConsolidatedTransaction.primary_account).distinct():
        if p_name and p_name.strip():
            accounts_set.add(p_name.strip())

    # Baseline seed accounts (e.g. from GnuCash chart of accounts that may have 0 transactions)
    accounts_set.add("ASSETS:DAIMOND- C & M Co.")
    accounts_set.add("INCOME:Rent")

    # Build all hierarchy paths
    all_paths: Set[str] = set()
    for acc in accounts_set:
        parts = [p.strip() for p in acc.split(':') if p.strip()]
        cur: List[str] = []
        for p in parts:
            cur.append(p)
            all_paths.add(':'.join(cur))

    existing_map = {a.full_name: a for a in db.query(models.ConsolidatedAccount).all()}
    added_count = 0

    for path in sorted(all_paths):
        if path not in existing_map:
            parts = path.split(':')
            leaf_name = parts[-1].strip()
            parent_name = ':'.join(parts[:-1]) if len(parts) > 1 else None
            root_t = infer_root_type(path)
            guj = DEFAULT_GUJARATI_MAP.get(path.upper()) or DEFAULT_GUJARATI_MAP.get(leaf_name.upper()) or leaf_name
            stream = infer_business_stream(path)

            new_acc = models.ConsolidatedAccount(
                full_name=path,
                name=leaf_name,
                parent_name=parent_name,
                root_type=root_t,
                gujarati_name=guj,
                business_stream=stream,
                display_order=100,
                is_active=True
            )
            db.add(new_acc)
            existing_map[path] = new_acc
            added_count += 1

    if added_count > 0:
        db.commit()
        consolidated_cache.invalidate()

    return added_count


def classify_business_stream(acc_name: str, db: Optional[Session] = None) -> str:
    cleaned = (acc_name or "").strip()
    if db:
        acc = db.query(models.ConsolidatedAccount).filter(models.ConsolidatedAccount.full_name == cleaned).first()
        if acc and acc.business_stream:
            return acc.business_stream
    return infer_business_stream(cleaned)


def classify_account(acc_name: str, db: Optional[Session] = None) -> Tuple[str, str]:
    cleaned = (acc_name or "").strip()
    if db:
        acc = db.query(models.ConsolidatedAccount).filter(models.ConsolidatedAccount.full_name == cleaned).first()
        if acc:
            group_map = {
                'ASSET': 'મૂડી રોકાણ / સંપત્તિ',
                'LIABILITY': 'ઉછીના & લોન',
                'EQUITY': 'મૂડી ખાતું',
                'INCOME': 'બિઝનેસ આવક',
                'EXPENSE': 'ઘરખર્ચ / વ્યવસાય ખર્ચ'
            }
            cat_group = group_map.get(acc.root_type, 'અન્ય વ્યવહારો')
            label = acc.gujarati_name or acc.name
            return (cat_group, label)

    root_t = infer_root_type(cleaned)
    group_map = {
        'ASSET': 'મૂડી રોકાણ / સંપત્તિ',
        'LIABILITY': 'ઉછીના & લોન',
        'EQUITY': 'મૂડી ખાતું',
        'INCOME': 'બિઝનેસ આવક',
        'EXPENSE': 'ઘરખર્ચ / વ્યવસાય ખર્ચ'
    }
    cat_group = group_map.get(root_t, 'અન્ય વ્યવહારો')
    leaf = cleaned.split(':')[-1].strip()
    label = DEFAULT_GUJARATI_MAP.get(cleaned.upper()) or DEFAULT_GUJARATI_MAP.get(leaf.upper()) or leaf
    return (cat_group, label)


def calculate_financial_year(dt: datetime) -> str:
    if dt.month >= 4:
        return f"{dt.year}-{str(dt.year + 1)[-2:]}"
    else:
        return f"{dt.year - 1}-{str(dt.year)[-2:]}"


def parse_date(date_str: str) -> date:
    cleaned = date_str.strip()
    for fmt in ("%d-%m-%Y", "%Y-%m-%d", "%d/%m/%Y", "%m/%d/%Y"):
        try:
            return datetime.strptime(cleaned, fmt).date()
        except ValueError:
            pass
    raise ValueError(f"Unknown date format: {date_str}")


def parse_float_amount(amt_str: Optional[str]) -> float:
    if not amt_str:
        return 0.0
    cleaned = amt_str.replace(",", "").replace("₹", "").replace("$", "").strip()
    if not cleaned:
        return 0.0
    try:
        return float(cleaned)
    except ValueError:
        return 0.0


def process_consolidated_csv(
    file_bytes: bytes,
    db: Session,
    type_file_bytes: Optional[bytes] = None,
    user_id: Optional[int] = None,
    filename: Optional[str] = None
) -> Dict[str, Any]:
    # 1. If type_file_bytes is provided, dynamically update/seed models.ConsolidatedAccount
    accounts_updated_count = 0
    if type_file_bytes:
        try:
            type_text = type_file_bytes.decode("utf-8-sig", errors="replace")
            type_reader = csv.DictReader(io.StringIO(type_text))
            existing_accs = {a.full_name: a for a in db.query(models.ConsolidatedAccount).all()}
            
            for r in type_reader:
                full_n = (r.get("Full Account Name") or "").strip()
                leaf_n = (r.get("Account Name") or "").strip()
                t = (r.get("Type") or "").strip().upper()
                if not full_n and leaf_n:
                    full_n = leaf_n
                if not leaf_n and full_n:
                    leaf_n = full_n.split(":")[-1].strip()
                
                if full_n and t:
                    parts = [p.strip() for p in full_n.split(':') if p.strip()]
                    parent = ':'.join(parts[:-1]) if len(parts) > 1 else None
                    guj = DEFAULT_GUJARATI_MAP.get(full_n.upper()) or DEFAULT_GUJARATI_MAP.get(leaf_n.upper()) or leaf_n
                    stream = infer_business_stream(full_n)

                    if full_n in existing_accs:
                        acc = existing_accs[full_n]
                        acc.name = leaf_n
                        acc.parent_name = parent
                        acc.root_type = t
                        if not acc.gujarati_name:
                            acc.gujarati_name = guj
                        if not acc.business_stream:
                            acc.business_stream = stream
                        acc.is_active = True
                    else:
                        new_acc = models.ConsolidatedAccount(
                            full_name=full_n,
                            name=leaf_n,
                            parent_name=parent,
                            root_type=t,
                            gujarati_name=guj,
                            business_stream=stream,
                            display_order=100,
                            is_active=True
                        )
                        db.add(new_acc)
                        existing_accs[full_n] = new_acc
                    accounts_updated_count += 1
            db.commit()
        except Exception as e:
            print(f"Error parsing type.csv: {e}")

    # Build live dynamic account type lookup
    acc_type_lookup: Dict[str, str] = {
        a.full_name: a.root_type for a in db.query(models.ConsolidatedAccount).all()
    }

    text_content = file_bytes.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text_content))
    rows = list(reader)

    if not rows:
        return {
            "total_rows_parsed": 0,
            "total_transactions_in_file": 0,
            "new_transactions_added": 0,
            "duplicate_transactions_skipped": 0,
            "is_duplicate_file": True,
            "message": "ફાઇલમાં કોઈ માન્ય ડેટા લાઈન મળેલ નથી.",
            "date_min": None,
            "date_max": None
        }

    # Group splits by Transaction ID or deterministic fingerprint
    tx_groups: Dict[str, List[Dict[str, str]]] = {}
    for r in rows:
        tx_id = r.get("Transaction ID", "").strip()
        if not tx_id:
            row_fp = f"{r.get('Date', '')}|{r.get('Description', '')}|{r.get('Amount Num.', '')}|{r.get('Full Account Name', '')}"
            tx_id = "FP_" + hashlib.sha256(row_fp.encode("utf-8")).hexdigest()[:24]
        if tx_id not in tx_groups:
            tx_groups[tx_id] = []
        tx_groups[tx_id].append(r)

    # Clear old records when uploading new CSV file
    db.query(models.ConsolidatedSplit).delete()
    db.query(models.ConsolidatedTransaction).delete()
    db.commit()

    new_tx_models = []
    all_dates = []

    for tx_id, splits in tx_groups.items():
        first = splits[0]
        try:
            tx_date = parse_date(first.get("Date", ""))
        except Exception:
            continue
        all_dates.append(tx_date)

        desc = (first.get("Description") or "").strip()
        notes = (first.get("Notes") or "").strip()
        number = (first.get("Number") or "").strip()
        fy = calculate_financial_year(datetime.combine(tx_date, datetime.min.time()))

        cb_split = next((s for s in splits if (s.get("Full Account Name") or "").strip() == "Cashbook"), None)
        other_split = next((s for s in splits if (s.get("Full Account Name") or "").strip() != "Cashbook"), None)

        inflow = 0.0
        outflow = 0.0
        is_journal = False

        if cb_split:
            cb_val = parse_float_amount(cb_split.get("Amount Num."))
            if cb_val > 0:
                inflow = cb_val
            else:
                outflow = abs(cb_val)
            primary_acc = other_split.get("Full Account Name", "").strip() if other_split else "Cashbook"
        else:
            is_journal = True
            pos_split = next((s for s in splits if parse_float_amount(s.get("Amount Num.")) > 0), None)
            neg_split = next((s for s in splits if parse_float_amount(s.get("Amount Num.")) < 0), None)

            if pos_split:
                val = abs(parse_float_amount(pos_split.get("Amount Num.")))
                primary_acc = pos_split.get("Full Account Name", "").strip()
            elif neg_split:
                val = abs(parse_float_amount(neg_split.get("Amount Num.")))
                primary_acc = neg_split.get("Full Account Name", "").strip()
            else:
                val = abs(parse_float_amount(first.get("Amount Num.")))
                primary_acc = first.get("Full Account Name", "").strip()

            inflow = val
            outflow = 0.0

        cat_group, _ = classify_account(primary_acc, db=db)
        biz_stream = classify_business_stream(primary_acc, db=db)
        if biz_stream == "અન્ય વ્યવસાય / આવક" or primary_acc == "Cashbook":
            for s in splits:
                s_acc = (s.get("Full Account Name") or "").strip()
                if s_acc != "Cashbook":
                    cand = classify_business_stream(s_acc, db=db)
                    if cand != "અન્ય વ્યવસાય / આવક":
                        biz_stream = cand
                        break

        tx_obj = models.ConsolidatedTransaction(
            tx_guid=tx_id,
            date=tx_date,
            number=number if number else None,
            description=desc,
            notes=notes if notes else None,
            inflow=inflow,
            outflow=outflow,
            primary_account=primary_acc,
            category_group=cat_group,
            business_stream=biz_stream,
            is_journal=is_journal,
            financial_year=fy,
            source_batch=filename,
            added_by=user_id
        )

        for s in splits:
            s_acc = (s.get("Full Account Name") or "").strip()
            s_amt = parse_float_amount(s.get("Amount Num."))
            s_memo = (s.get("Memo") or "").strip()
            acc_type = acc_type_lookup.get(s_acc) or infer_root_type(s_acc)

            split_obj = models.ConsolidatedSplit(
                account_name=s_acc,
                account_type=acc_type,
                amount=s_amt,
                memo=s_memo if s_memo else None
            )
            tx_obj.splits.append(split_obj)

        new_tx_models.append(tx_obj)

    if new_tx_models:
        db.add_all(new_tx_models)
        db.commit()

    # Automatically synchronize any newly discovered accounts into models.ConsolidatedAccount
    sync_consolidated_accounts(db)
    invalidate_consolidated_cache()
    global _accounts_synced
    _accounts_synced = True

    total_in_file = len(tx_groups)
    new_added = len(new_tx_models)
    msg = f"જૂનો હિસાબ સાફ કરીને નવા {new_added} વ્યવહારો સફળતાપૂર્વક સાચવવામાં આવ્યા."
    if accounts_updated_count > 0:
        msg += f" ({accounts_updated_count} એકાઉન્ટ પ્રકાર અપડેટ થયા)"

    d_min = min(all_dates).strftime("%d-%m-%Y") if all_dates else None
    d_max = max(all_dates).strftime("%d-%m-%Y") if all_dates else None

    return {
        "total_rows_parsed": len(rows),
        "total_transactions_in_file": total_in_file,
        "new_transactions_added": new_added,
        "duplicate_transactions_skipped": 0,
        "is_duplicate_file": False,
        "message": msg,
        "date_min": d_min,
        "date_max": d_max
    }


# ═══════════════════════════════════════════════════════════════════════════
# GENERIC DYNAMIC TREE BUILDER (Works for arbitrary accounts, categories & depth)
# ═══════════════════════════════════════════════════════════════════════════

def build_generic_statement_tree(
    accounts: List[models.ConsolidatedAccount],
    amt_map: Dict[str, float]
) -> List[Dict[str, Any]]:
    """
    Builds a generic hierarchical tree from accounts and aggregate amounts.
    Sums up all children recursively to their parent nodes.
    Supports arbitrary depth (0, 1, 2, 3... levels) with zero hardcoded account names.
    """
    node_map: Dict[str, Dict[str, Any]] = {}

    for a in accounts:
        raw_amt = amt_map.get(a.full_name, 0.0)
        # Sign normalization:
        # ASSET, CASH, BANK, EXPENSE: normal balance is Debit (+) -> Display Balance = raw_amt
        # LIABILITY, EQUITY, INCOME: normal balance is Credit (-) in raw GnuCash splits -> Display Balance = -raw_amt
        if a.root_type in ('INCOME', 'LIABILITY', 'EQUITY'):
            direct_bal = -raw_amt
        else:
            direct_bal = raw_amt

        node_map[a.full_name] = {
            'id': a.id,
            'name': a.name,
            'full_name': a.full_name,
            'parent_name': a.parent_name,
            'root_type': a.root_type,
            'gujarati_name': a.gujarati_name or a.name,
            'business_stream': a.business_stream,
            'direct_balance': direct_bal,
            'balance': direct_bal,
            'children': []
        }

    # Build parent-child links
    root_nodes: List[Dict[str, Any]] = []
    for full_name, node in node_map.items():
        p_name = node['parent_name']
        if p_name and p_name in node_map:
            node_map[p_name]['children'].append(node)
        else:
            root_nodes.append(node)

    # Recursive balance rollup
    def rollup(n: Dict[str, Any]) -> float:
        child_sum = 0.0
        for c in n['children']:
            child_sum += rollup(c)
        n['children'].sort(key=lambda x: (x['name'].upper()))
        n['has_children'] = len(n['children']) > 0
        n['balance'] = round(n['direct_balance'] + child_sum, 2)
        return n['balance']

    for r in root_nodes:
        rollup(r)

    root_nodes.sort(key=lambda x: (x['root_type'], x['name'].upper()))
    return root_nodes


def _parse_iso_date(val: Optional[str]) -> Optional[date]:
    if not val or not val.strip():
        return None
    try:
        return datetime.strptime(val.strip(), "%Y-%m-%d").date()
    except ValueError:
        return None


def get_accounts_tree_data(
    db: Session,
    start_date_str: Optional[str] = None,
    end_date_str: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """
    Dynamic Hierarchical Tree Builder for Chart of Accounts.
    Reads directly from database splits and models.ConsolidatedAccount.
    """
    cache_key = f"accounts_tree:{start_date_str or 'all'}:{end_date_str or 'all'}"
    cached = consolidated_cache.get(cache_key)
    if cached is not None:
        return cached

    ensure_accounts_synced(db)

    start_d = _parse_iso_date(start_date_str)
    end_d = _parse_iso_date(end_date_str)

    split_q = db.query(
        models.ConsolidatedSplit.account_name,
        func.sum(models.ConsolidatedSplit.amount).label('total'),
        func.count(models.ConsolidatedSplit.id).label('tx_count')
    )
    if start_d or end_d:
        split_q = split_q.join(models.ConsolidatedTransaction)
        if start_d:
            split_q = split_q.filter(models.ConsolidatedTransaction.date >= start_d)
        if end_d:
            split_q = split_q.filter(models.ConsolidatedTransaction.date <= end_d)

    rows = split_q.group_by(models.ConsolidatedSplit.account_name).all()

    amt_map = {name: round(float(total or 0.0), 2) for name, total, _ in rows}
    cnt_map = {name: int(cnt or 0) for name, _, cnt in rows}
    all_accs = db.query(models.ConsolidatedAccount).filter(models.ConsolidatedAccount.is_active == True).all()

    roots = build_generic_statement_tree(all_accs, amt_map)

    # Map order for standard accounting presentation
    order_map = {
        'ASSETS': 1,
        'CAP. OLD-MONEY 24-25': 2,
        'CAPITAL ACC': 3,
        'CASHBOOK': 4,
        'EXPENSES': 5,
        'INCOME': 6,
        'LIABILITIES': 7
    }

    # Helper to convert to AccountTreeNode format expected by frontend tree
    def format_tree_node(n: Dict[str, Any]) -> Dict[str, Any]:
        children_fmt = [format_tree_node(c) for c in n['children']]
        direct_cnt = cnt_map.get(n['full_name'], 0)
        total_cnt = direct_cnt + sum(c['tx_count'] for c in children_fmt)
        return {
            'name': n['name'],
            'full_name': n['full_name'],
            'type': n['root_type'],
            'gujarati_name': n['gujarati_name'],
            'balance': round(n['balance'], 2),
            'tx_count': total_cnt,
            'has_children': n['has_children'],
            'children': children_fmt
        }

    formatted = [format_tree_node(r) for r in roots]
    formatted.sort(key=lambda r: (order_map.get(r['name'].upper(), 99), r['name'].upper()))
    consolidated_cache.set(cache_key, formatted)
    return formatted


def get_balance_sheet_data(
    db: Session,
    as_of_date_str: Optional[str] = None,
    start_date_str: Optional[str] = None,
    end_date_str: Optional[str] = None,
) -> Dict[str, Any]:
    """
    100% Dynamic Multicolumn Balance Sheet calculation.
    Assets = Liabilities + Equity
    Uses models.ConsolidatedAccount to dynamically assemble any number of Asset,
    Liability, and Equity accounts with zero hardcoded names.
    Supports both as-of-date cutoff and [start_date, end_date] period filtering.
    """
    effective_end_str = end_date_str or as_of_date_str
    cache_key = f"balance_sheet:{start_date_str or 'all'}:{effective_end_str or 'all'}"
    cached = consolidated_cache.get(cache_key)
    if cached is not None:
        return cached

    ensure_accounts_synced(db)

    start_d = _parse_iso_date(start_date_str)
    end_d = _parse_iso_date(effective_end_str)
    if start_date_str is None and end_date_str is None and as_of_date_str is None:
        # Backward compatibility: default cutoff when no params supplied
        end_d = date(2026, 12, 31)

    split_q = db.query(
        models.ConsolidatedSplit.account_name,
        func.sum(models.ConsolidatedSplit.amount)
    )
    if start_d or end_d:
        split_q = split_q.join(models.ConsolidatedTransaction)
        if start_d:
            split_q = split_q.filter(models.ConsolidatedTransaction.date >= start_d)
        if end_d:
            split_q = split_q.filter(models.ConsolidatedTransaction.date <= end_d)

    splits = split_q.group_by(models.ConsolidatedSplit.account_name).all()

    amt_map = {n: round(float(a or 0.0), 2) for n, a in splits}
    all_accs = db.query(models.ConsolidatedAccount).filter(models.ConsolidatedAccount.is_active == True).all()

    # 1. Assets (All accounts marked ASSET, CASH, BANK)
    asset_accs = [a for a in all_accs if a.root_type in ('ASSET', 'CASH', 'BANK')]
    asset_roots = build_generic_statement_tree(asset_accs, amt_map)
    total_asset = round(sum(r['balance'] for r in asset_roots), 2)

    # Separate main ASSETS root from standalone asset accounts (e.g. Cashbook, Old-Money)
    assets_group = next((r for r in asset_roots if r['name'].upper() == 'ASSETS'), None)
    assets_children = assets_group['children'] if assets_group else [r for r in asset_roots if r['has_children']]
    standalone_assets = [r for r in asset_roots if r != assets_group and not r.get('parent_name')]

    # 2. Liabilities (All accounts marked LIABILITY)
    liab_accs = [a for a in all_accs if a.root_type == 'LIABILITY']
    liab_roots = build_generic_statement_tree(liab_accs, amt_map)
    total_liab = round(sum(r['balance'] for r in liab_roots), 2)

    liab_group = next((r for r in liab_roots if r['name'].upper() == 'LIABILITIES'), None)
    liab_children = liab_group['children'] if liab_group else liab_roots

    # 3. Equity (All accounts marked EQUITY)
    equity_accs = [a for a in all_accs if a.root_type == 'EQUITY']
    equity_roots = build_generic_statement_tree(equity_accs, amt_map)
    total_explicit_equity = round(sum(r['balance'] for r in equity_roots), 2)

    # Accounting Identity: Retained Earnings balances Assets with Liabilities and Capital
    unrealized_gains = 0.0
    retained_earnings = round(total_asset - total_liab - total_explicit_equity, 2)
    total_equity = round(total_explicit_equity + unrealized_gains + retained_earnings, 2)
    total_liab_and_equity = round(total_liab + total_equity, 2)

    cap_acc = total_explicit_equity
    if start_d and end_d:
        formatted_span = f"{start_d.strftime('%d-%m-%Y')} → {end_d.strftime('%d-%m-%Y')}"
        as_of_iso = end_d.strftime("%Y-%m-%d")
    elif end_d:
        formatted_span = end_d.strftime("%d-%m-%Y")
        as_of_iso = end_d.strftime("%Y-%m-%d")
    else:
        formatted_span = "All Time"
        as_of_iso = ""

    result = {
        "as_of_date": as_of_iso,
        "as_of_date_formatted": formatted_span,
        "assets": {
            "root_name": "ASSETS",
            "root_total": round(assets_group['balance'] if assets_group else total_asset, 2),
            "children": assets_children,
            "standalone": standalone_assets,
            "total_asset": total_asset,
            "tree": asset_roots
        },
        "liabilities": {
            "root_name": "LIABILITIES",
            "root_total": round(liab_group['balance'] if liab_group else total_liab, 2),
            "children": liab_children,
            "total_liability": total_liab,
            "tree": liab_roots
        },
        "equity": {
            "accounts": equity_roots,
            "capital_acc": round(cap_acc, 2),
            "capital_acc_name": "Capital Acc",
            "capital_acc_full": "Capital Acc",
            "unrealized_gains": round(unrealized_gains, 2),
            "retained_earnings": round(retained_earnings, 2),
            "total_equity": round(total_equity, 2),
            "tree": equity_roots
        },
        "total_liability_and_equity": total_liab_and_equity
    }
    consolidated_cache.set(cache_key, result)
    return result


def get_income_statement_data(
    db: Session,
    start_date_str: Optional[str] = None,
    end_date_str: Optional[str] = None
) -> Dict[str, Any]:
    """
    100% Dynamic Multicolumn Income Statement calculation.
    Net Income = Total Income - Total Expense
    Uses generic recursive trees to render any depth of income or expense categories dynamically.
    """
    cache_key = f"income_stmt:{start_date_str or 'default'}:{end_date_str or 'default'}"
    cached = consolidated_cache.get(cache_key)
    if cached is not None:
        return cached

    ensure_accounts_synced(db)

    if start_date_str:
        try:
            start_d = datetime.strptime(start_date_str, "%Y-%m-%d").date()
        except ValueError:
            start_d = date(2025, 11, 1)
    else:
        start_d = date(2025, 11, 1)

    if end_date_str:
        try:
            end_d = datetime.strptime(end_date_str, "%Y-%m-%d").date()
        except ValueError:
            end_d = date(2026, 12, 31)
    else:
        end_d = date(2026, 12, 31)

    splits = db.query(
        models.ConsolidatedSplit.account_name,
        func.sum(models.ConsolidatedSplit.amount)
    ).join(models.ConsolidatedTransaction).filter(
        models.ConsolidatedTransaction.date >= start_d,
        models.ConsolidatedTransaction.date <= end_d
    ).group_by(models.ConsolidatedSplit.account_name).all()

    amt_map = {n: float(a or 0.0) for n, a in splits}
    all_accs = db.query(models.ConsolidatedAccount).filter(models.ConsolidatedAccount.is_active == True).all()

    # 1. Income Tree
    inc_accs = [a for a in all_accs if a.root_type == 'INCOME']
    inc_roots = build_generic_statement_tree(inc_accs, amt_map)
    total_income = round(sum(r['balance'] for r in inc_roots), 2)

    inc_group = next((r for r in inc_roots if r['name'].upper() == 'INCOME'), None)
    inc_children = inc_group['children'] if inc_group else inc_roots

    # 2. Expense Tree
    exp_accs = [a for a in all_accs if a.root_type == 'EXPENSE']
    exp_roots = build_generic_statement_tree(exp_accs, amt_map)
    total_expense = round(sum(r['balance'] for r in exp_roots), 2)

    exp_group = next((r for r in exp_roots if r['name'].upper() == 'EXPENSES'), None)
    exp_children = exp_group['children'] if exp_group else exp_roots

    # Backward compatibility helper for BHEGA
    bhega_node = next((c for c in exp_children if c['name'].upper() == 'BHEGA'), None)

    net_income = round(total_income - total_expense, 2)

    result = {
        "start_date": start_d.strftime("%Y-%m-%d"),
        "end_date": end_d.strftime("%Y-%m-%d"),
        "start_date_formatted": start_d.strftime("%d-%m-%Y"),
        "end_date_formatted": end_d.strftime("%d-%m-%Y"),
        "income": {
            "root_name": "INCOME",
            "root_total": total_income,
            "children": inc_children,
            "total_income": total_income,
            "tree": inc_roots
        },
        "expense": {
            "root_name": "EXPENSES",
            "root_total": total_expense,
            "bhega": bhega_node,
            "children": exp_children,
            "total_expense": total_expense,
            "tree": exp_roots
        },
        "net_income": net_income
    }
    consolidated_cache.set(cache_key, result)
    return result


def get_account_statement_data(
    db: Session,
    account_name: str,
    limit: Optional[int] = None,
    offset: int = 0,
    search: Optional[str] = None,
    start_date_str: Optional[str] = None,
    end_date_str: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Returns ledger statement for a single account in 2 DB queries (zero N+1).
    Caches full statement in memory and supports optional search, date filter, + pagination slicing.
    """
    base_cache_key = f"stmt_full:{account_name}:{start_date_str or 'all'}:{end_date_str or 'all'}"
    full_data = consolidated_cache.get(base_cache_key)

    if full_data is None:
        prefix = f"{account_name}:"
        start_d = _parse_iso_date(start_date_str)
        end_d = _parse_iso_date(end_date_str)

        # 1. Load all account metadata once into memory (1 query)
        all_accs = db.query(models.ConsolidatedAccount).all()
        acc_map = {a.full_name: a for a in all_accs}

        acc = acc_map.get(account_name)
        acc_type = acc.root_type if acc else infer_root_type(account_name)
        guj = acc.gujarati_name if acc else DEFAULT_GUJARATI_MAP.get(account_name.upper())

        if acc_type in ('ASSET', 'CASH', 'BANK'):
            allowed_types = ('ASSET', 'CASH', 'BANK')
        else:
            allowed_types = (acc_type,)

        # 2. Fetch matching transactions + batch-load all splits via selectinload (2 queries total)
        # Ordered chronologically (oldest -> newest) so running balance progresses to closing balance.
        tx_q = (
            db.query(models.ConsolidatedTransaction)
            .options(selectinload(models.ConsolidatedTransaction.splits))
            .filter(
                models.ConsolidatedTransaction.splits.any(
                    ((models.ConsolidatedSplit.account_name == account_name) |
                     (models.ConsolidatedSplit.account_name.startswith(prefix))) &
                    models.ConsolidatedSplit.account_type.in_(allowed_types)
                )
            )
        )
        if start_d:
            tx_q = tx_q.filter(models.ConsolidatedTransaction.date >= start_d)
        if end_d:
            tx_q = tx_q.filter(models.ConsolidatedTransaction.date <= end_d)

        txs = (
            tx_q.order_by(
                models.ConsolidatedTransaction.date.asc(),
                models.ConsolidatedTransaction.id.asc()
            )
            .all()
        )

        def label_from_mem(full_n: str) -> str:
            a_obj = acc_map.get(full_n)
            if a_obj and a_obj.gujarati_name:
                return a_obj.gujarati_name
            leaf = full_n.split(':')[-1]
            return (
                DEFAULT_GUJARATI_MAP.get(full_n.upper())
                or DEFAULT_GUJARATI_MAP.get(leaf.upper())
                or leaf
            )

        debit_normal = acc_type in ('ASSET', 'CASH', 'BANK', 'EXPENSE')
        total_in_paise = 0
        total_out_paise = 0
        total_debit_paise = 0
        total_credit_paise = 0
        running_paise = 0
        unbalanced_tx_ids: List[int] = []
        tx_list = []

        for t in txs:
            # Integer paise math avoids IEEE-754 floating-point drift
            amt_paise = sum(
                int(round((sp.amount or 0.0) * 100))
                for sp in t.splits
                if (sp.account_name == account_name or sp.account_name.startswith(prefix))
                and sp.account_type in allowed_types
            )
            amt = amt_paise / 100.0

            # Double-entry invariant: all splits in a transaction must sum to 0 paise
            tx_split_sum_paise = sum(int(round((sp.amount or 0.0) * 100)) for sp in t.splits)
            tx_ok = tx_split_sum_paise == 0
            if not tx_ok:
                unbalanced_tx_ids.append(t.id)

            debit_paise = amt_paise if amt_paise > 0 else 0
            credit_paise = abs(amt_paise) if amt_paise < 0 else 0
            total_debit_paise += debit_paise
            total_credit_paise += credit_paise

            if debit_normal:
                running_paise += debit_paise - credit_paise
                row_side = 'Dr' if running_paise >= 0 else 'Cr'
            else:
                running_paise += credit_paise - debit_paise
                row_side = 'Cr' if running_paise >= 0 else 'Dr'

            if acc_type in ('ASSET', 'CASH', 'BANK'):
                in_p = debit_paise
                out_p = credit_paise
            elif acc_type in ('LIABILITY', 'EQUITY', 'INCOME'):
                in_p = credit_paise
                out_p = debit_paise
            else:  # EXPENSE
                in_p = credit_paise
                out_p = debit_paise

            total_in_paise += in_p
            total_out_paise += out_p

            contra_splits = [
                sp for sp in t.splits
                if sp.account_name != account_name and not sp.account_name.startswith(prefix)
            ]
            if len(contra_splits) == 1:
                contra_acc = contra_splits[0].account_name
                contra_label = label_from_mem(contra_acc)
            elif len(contra_splits) > 1:
                unique_accs = list(dict.fromkeys(sp.account_name for sp in contra_splits))
                contra_acc = ', '.join(unique_accs)
                contra_label = f"બહુવિધ ખાતા ({len(unique_accs)})"
            else:
                contra_acc = t.primary_account or "-"
                contra_label = contra_acc

            tx_list.append({
                "id": t.id,
                "date": t.date.strftime("%Y-%m-%d"),
                "description": t.description,
                "notes": t.notes,
                "primary_account": t.primary_account,
                "business_stream": t.business_stream,
                "transfer_account": contra_acc,
                "transfer_account_label": contra_label,
                "debit": debit_paise / 100.0,
                "credit": credit_paise / 100.0,
                "running_balance": abs(running_paise) / 100.0,
                "running_signed": running_paise / 100.0,
                "balance_side": row_side,
                "tx_reconciled": tx_ok,
                "inflow": in_p / 100.0,
                "outflow": out_p / 100.0,
                "split_amount": amt,
                "splits": [
                    {
                        "account_name": sp.account_name,
                        "amount": sp.amount,
                        "memo": sp.memo
                    }
                    for sp in t.splits
                ]
            })

        closing_paise = (total_debit_paise - total_credit_paise) if debit_normal else (total_credit_paise - total_debit_paise)
        closing_side = ('Dr' if closing_paise >= 0 else 'Cr') if debit_normal else ('Cr' if closing_paise >= 0 else 'Dr')
        net_bal_paise = (total_out_paise - total_in_paise) if acc_type == 'EXPENSE' else (total_in_paise - total_out_paise)
        all_reconciled = (len(unbalanced_tx_ids) == 0) and (closing_paise == running_paise)

        full_data = {
            "account_name": account_name,
            "root_type": acc_type,
            "gujarati_name": guj,
            "opening_balance": 0.0,
            "total_debit": total_debit_paise / 100.0,
            "total_credit": total_credit_paise / 100.0,
            "closing_balance": abs(closing_paise) / 100.0,
            "closing_signed": closing_paise / 100.0,
            "closing_side": closing_side,
            "reconciled": all_reconciled,
            "unbalanced_count": len(unbalanced_tx_ids),
            "total_inflow": total_in_paise / 100.0,
            "total_outflow": total_out_paise / 100.0,
            "net_balance": net_bal_paise / 100.0,
            "transaction_count": len(tx_list),
            "transactions": tx_list
        }
        consolidated_cache.set(base_cache_key, full_data)

    # Apply optional search + pagination without mutating cached full_data
    txs_out = full_data["transactions"]
    if search and search.strip():
        q = search.strip().lower()
        txs_out = [
            tx for tx in txs_out
            if q in (tx["description"] or "").lower()
            or q in (tx["notes"] or "").lower()
            or q in (tx["date"] or "").lower()
            or q in (tx["transfer_account"] or "").lower()
            or q in (tx["transfer_account_label"] or "").lower()
        ]

    total_matching = len(txs_out)
    if limit is not None and limit > 0:
        sliced = txs_out[offset: offset + limit]
        has_more = (offset + limit) < total_matching
    else:
        sliced = txs_out
        has_more = False

    return {
        "account_name": full_data["account_name"],
        "root_type": full_data["root_type"],
        "gujarati_name": full_data["gujarati_name"],
        "opening_balance": full_data["opening_balance"],
        "total_debit": full_data["total_debit"],
        "total_credit": full_data["total_credit"],
        "closing_balance": full_data["closing_balance"],
        "closing_signed": full_data["closing_signed"],
        "closing_side": full_data["closing_side"],
        "reconciled": full_data["reconciled"],
        "unbalanced_count": full_data["unbalanced_count"],
        "total_inflow": full_data["total_inflow"],
        "total_outflow": full_data["total_outflow"],
        "net_balance": full_data["net_balance"],
        "transaction_count": full_data["transaction_count"],
        "total_matching": total_matching,
        "has_more": has_more,
        "transactions": sliced
    }


def get_all_registered_accounts(db: Session) -> List[Dict[str, Any]]:
    cached = consolidated_cache.get("registered_accounts")
    if cached is not None:
        return cached

    ensure_accounts_synced(db)
    accs = db.query(models.ConsolidatedAccount).order_by(
        models.ConsolidatedAccount.root_type,
        models.ConsolidatedAccount.display_order,
        models.ConsolidatedAccount.full_name
    ).all()

    res = [
        {
            "id": a.id,
            "full_name": a.full_name,
            "name": a.name,
            "parent_name": a.parent_name,
            "root_type": a.root_type,
            "gujarati_name": a.gujarati_name,
            "business_stream": a.business_stream,
            "display_order": a.display_order,
            "is_active": a.is_active
        }
        for a in accs
    ]
    consolidated_cache.set("registered_accounts", res)
    return res


def update_account_metadata(
    db: Session,
    account_id: int,
    gujarati_name: Optional[str] = None,
    business_stream: Optional[str] = None,
    display_order: Optional[int] = None,
    is_active: Optional[bool] = None
) -> Dict[str, Any]:
    acc = db.query(models.ConsolidatedAccount).filter(models.ConsolidatedAccount.id == account_id).first()
    if not acc:
        raise ValueError("Account not found")

    if gujarati_name is not None:
        acc.gujarati_name = gujarati_name.strip()
    if business_stream is not None:
        acc.business_stream = business_stream.strip()
    if display_order is not None:
        acc.display_order = display_order
    if is_active is not None:
        acc.is_active = is_active

    db.commit()
    db.refresh(acc)
    invalidate_consolidated_cache()

    return {
        "id": acc.id,
        "full_name": acc.full_name,
        "name": acc.name,
        "parent_name": acc.parent_name,
        "root_type": acc.root_type,
        "gujarati_name": acc.gujarati_name,
        "business_stream": acc.business_stream,
        "display_order": acc.display_order,
        "is_active": acc.is_active
    }


def _match_member_from_loaded(
    txs: List[models.ConsolidatedTransaction],
    acc_meta_map: Dict[str, str],
    cashbook_accounts: List[str],
    mention_keywords: List[str],
) -> List[Dict[str, Any]]:
    """Pure in-memory matcher over preloaded transactions & account labels."""
    clean_keywords: List[str] = []
    seen_lower: Set[str] = set()
    for raw in mention_keywords or []:
        kw = (raw or "").strip()
        if kw and kw.lower() not in seen_lower:
            seen_lower.add(kw.lower())
            clean_keywords.append(kw)

    if not clean_keywords:
        return []

    patterns = [
        (
            kw,
            re.compile(r"(?<![A-Za-z0-9])" + re.escape(kw) + r"(?![A-Za-z0-9])", re.IGNORECASE),
        )
        for kw in clean_keywords
    ]

    clean_accounts = [a.strip() for a in (cashbook_accounts or []) if a and a.strip()]
    use_all_expenses = len(clean_accounts) == 0 or "ALL_EXPENSES" in clean_accounts

    def is_target_account(acc_name: str, acc_type: str) -> bool:
        if not acc_name:
            return False
        if use_all_expenses:
            return (
                acc_name == "EXPENSES"
                or acc_name.startswith("EXPENSES:")
                or acc_type.upper() == "EXPENSE"
            )
        for prefix in clean_accounts:
            if acc_name == prefix or acc_name.startswith(prefix + ":"):
                return True
        return False

    matched: List[Dict[str, Any]] = []
    for tx in txs:
        matching_splits = [
            sp for sp in (tx.splits or [])
            if is_target_account(sp.account_name, sp.account_type)
        ]
        if not matching_splits:
            continue

        net_paise = sum(int(round((sp.amount or 0.0) * 100)) for sp in matching_splits)
        if net_paise <= 0:
            continue

        haystack_parts = [tx.description or "", tx.notes or ""] + [
            sp.memo or "" for sp in matching_splits
        ]
        haystack = " ".join(p for p in haystack_parts if p).strip()
        if not haystack:
            continue

        hit_kw: Optional[str] = None
        for kw, pat in patterns:
            if pat.search(haystack):
                hit_kw = kw
                break
        if not hit_kw:
            continue

        target_split = max(matching_splits, key=lambda s: int(round((s.amount or 0.0) * 100)))
        acc_full = target_split.account_name
        acc_label = acc_meta_map.get(acc_full) or acc_full.split(":")[-1]

        contra_splits = [
            sp for sp in (tx.splits or [])
            if sp.account_name != acc_full
        ]
        if contra_splits:
            contra_names = []
            for cs in contra_splits:
                lbl = acc_meta_map.get(cs.account_name) or cs.account_name
                if lbl not in contra_names:
                    contra_names.append(lbl)
            contra_label = ", ".join(contra_names)
        else:
            contra_label = "Cashbook"

        matched.append({
            "tx_id": tx.id,
            "date": tx.date,
            "description": tx.description or "",
            "matched_keyword": hit_kw,
            "account_name": acc_full,
            "account_gujarati_name": acc_label,
            "contra_account": contra_label,
            "amount": net_paise / 100.0,
        })

    return matched


def _load_expense_txs_and_acc_map(
    db: Session,
    account_prefixes: Optional[List[str]] = None,
) -> Tuple[List[models.ConsolidatedTransaction], Dict[str, str]]:
    """Fetch account label lookup + matching transactions with splits in 2 queries total."""
    ensure_accounts_synced(db)
    acc_rows = db.query(
        models.ConsolidatedAccount.full_name,
        models.ConsolidatedAccount.gujarati_name,
        models.ConsolidatedAccount.name,
    ).all()
    acc_meta_map: Dict[str, str] = {
        full_n: (guj_n or leaf_n or full_n) for full_n, guj_n, leaf_n in acc_rows
    }

    tx_q = db.query(models.ConsolidatedTransaction).options(
        selectinload(models.ConsolidatedTransaction.splits)
    )
    if account_prefixes:
        from sqlalchemy import or_
        clauses = []
        for p in account_prefixes:
            if p == "__EXPENSE__":
                clauses.append(models.ConsolidatedSplit.account_name == "EXPENSES")
                clauses.append(models.ConsolidatedSplit.account_name.startswith("EXPENSES:"))
                clauses.append(models.ConsolidatedSplit.account_type.in_(("EXPENSE", "expense", "Expense")))
            else:
                clauses.append(models.ConsolidatedSplit.account_name == p)
                clauses.append(models.ConsolidatedSplit.account_name.startswith(p + ":"))
        if clauses:
            tx_q = tx_q.filter(models.ConsolidatedTransaction.splits.any(or_(*clauses)))

    txs = tx_q.order_by(
        models.ConsolidatedTransaction.date.desc(),
        models.ConsolidatedTransaction.id.desc(),
    ).all()
    return txs, acc_meta_map


def match_member_cashbook_expenses(
    db: Session,
    cashbook_accounts: List[str],
    mention_keywords: List[str],
) -> List[Dict[str, Any]]:
    """
    Scan consolidated Cashbook transactions matching any of the member's
    configured keywords (case-insensitive token boundary, e.g. H.T, H.t)
    within the selected Cashbook accounts (or all EXPENSES:* accounts).
    """
    if not any((k or "").strip() for k in (mention_keywords or [])):
        return []

    clean_accounts = [a.strip() for a in (cashbook_accounts or []) if a and a.strip()]
    use_all_expenses = len(clean_accounts) == 0 or "ALL_EXPENSES" in clean_accounts
    sql_prefixes = ["__EXPENSE__"] if use_all_expenses else clean_accounts

    txs, acc_meta_map = _load_expense_txs_and_acc_map(db, sql_prefixes)
    return _match_member_from_loaded(txs, acc_meta_map, cashbook_accounts, mention_keywords)


def get_unmatched_cashbook_expenses(db: Session) -> List[Dict[str, Any]]:
    """
    Return all Cashbook EXPENSE transactions that do NOT match any configured
    FamilyMember keyword/account rule — representing shared/unassigned 'Bhega Kharch'.
    Single-pass over loaded transactions (eliminates N+1 member loop reloads).
    """
    from cache_utils import entity_cache
    cached = entity_cache.get("expenses_feed:bhega_unmatched")
    if cached is not None:
        return cached

    members = db.query(
        models.FamilyMember.cashbook_accounts,
        models.FamilyMember.mention_keywords,
    ).all()

    # Load all transactions only if a member targets non-EXPENSE custom prefixes;
    # otherwise SQL-filter strictly to EXPENSE splits.
    needs_non_expense = any(
        any(
            (a or "").strip()
            and (a or "").strip() != "ALL_EXPENSES"
            and not (a or "").strip().upper().startswith("EXPENSES")
            for a in (accs or [])
        )
        for accs, _ in members
    )
    txs, acc_meta_map = _load_expense_txs_and_acc_map(
        db, None if needs_non_expense else ["__EXPENSE__"]
    )

    matched_tx_ids: Set[int] = set()
    for cb_accs, kws in members:
        member_matches = _match_member_from_loaded(
            txs, acc_meta_map, cb_accs or [], kws or []
        )
        for item in member_matches:
            matched_tx_ids.add(item["tx_id"])

    unmatched: List[Dict[str, Any]] = []
    for tx in txs:
        if tx.id in matched_tx_ids:
            continue

        exp_splits = [
            sp
            for sp in (tx.splits or [])
            if sp.account_name
            and (
                sp.account_name == "EXPENSES"
                or sp.account_name.startswith("EXPENSES:")
                or (sp.account_type or "").upper() == "EXPENSE"
            )
        ]
        if not exp_splits:
            continue

        net_paise = sum(int(round((sp.amount or 0.0) * 100)) for sp in exp_splits)
        if net_paise <= 0:
            continue

        target_split = max(exp_splits, key=lambda s: int(round((s.amount or 0.0) * 100)))
        acc_full = target_split.account_name
        acc_label = acc_meta_map.get(acc_full) or acc_full.split(":")[-1]

        contra_splits = [
            sp for sp in (tx.splits or []) if sp.account_name != acc_full
        ]
        if contra_splits:
            contra_names: List[str] = []
            for cs in contra_splits:
                lbl = acc_meta_map.get(cs.account_name) or cs.account_name
                if lbl not in contra_names:
                    contra_names.append(lbl)
            contra_label = ", ".join(contra_names)
        else:
            contra_label = "Cashbook"

        unmatched.append({
            "tx_id": tx.id,
            "date": tx.date,
            "description": tx.description or "",
            "matched_keyword": "",
            "account_name": acc_full,
            "account_gujarati_name": acc_label,
            "contra_account": contra_label,
            "amount": net_paise / 100.0,
        })

    entity_cache.set("expenses_feed:bhega_unmatched", unmatched)
    return unmatched
