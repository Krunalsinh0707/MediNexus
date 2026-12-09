"""Read-only, source-derived behavior proof for the Linux disposable schema.

No engines, environment loading, mutation, runtime sequence reads, or builtin
body audit. PostgreSQL 18 catalog shapes still require native validation.
"""
import re
from collections import Counter

from sqlalchemy import BigInteger, SmallInteger, Integer, String, Table, Column, text
from scripts import linux_schema_catalog as c


GUARD_SETTINGS = text("""
SELECT current_setting('session_replication_role') AS replication_role,
 current_setting('standard_conforming_strings') AS standard_strings
""")
COLUMNS = text("""
SELECT n.nspname AS schema,r.relname AS relation,a.attname AS name,
 a.attidentity AS identity,a.attgenerated AS generated,
 NOT a.attnotnull AS nullable,
 pg_get_expr(d.adbin,d.adrelid,false) AS expression,
 tn.nspname AS type_schema,t.typname AS type_name,
 ARRAY(SELECT e.enumlabel FROM pg_enum e WHERE e.enumtypid=t.oid ORDER BY e.enumsortorder) AS labels
FROM pg_attribute a JOIN pg_class r ON r.oid=a.attrelid
JOIN pg_namespace n ON n.oid=r.relnamespace
JOIN pg_type t ON t.oid=a.atttypid JOIN pg_namespace tn ON tn.oid=t.typnamespace
LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
WHERE n.nspname='public' AND r.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped
""")
SEQUENCES = text("""
SELECT n.nspname AS schema,r.relname AS name,tn.nspname AS type_schema,t.typname AS type_name,
 s.seqstart AS start,s.seqincrement AS increment,s.seqmin AS minimum,s.seqmax AS maximum,
 s.seqcache AS cache,s.seqcycle AS cycle,
 ARRAY(SELECT rn.nspname||'.'||rr.relname||'.'||a.attname||':'||d.deptype::text
 FROM pg_depend d JOIN pg_class rr ON rr.oid=d.refobjid
 JOIN pg_namespace rn ON rn.oid=rr.relnamespace
 JOIN pg_attribute a ON a.attrelid=rr.oid AND a.attnum=d.refobjsubid
 WHERE d.classid='pg_class'::regclass AND d.objid=r.oid AND d.objsubid=0
 AND d.refclassid='pg_class'::regclass AND d.deptype IN ('a','i') ORDER BY 1) AS attachments
FROM pg_sequence s JOIN pg_class r ON r.oid=s.seqrelid
JOIN pg_namespace n ON n.oid=r.relnamespace
JOIN pg_type t ON t.oid=s.seqtypid JOIN pg_namespace tn ON tn.oid=t.typnamespace
WHERE n.nspname='public'
""")
RELATIONS = text("""
SELECT n.nspname AS schema,r.relname AS name,r.relkind AS kind,
 pg_get_userbyid(r.relowner) AS owner,r.relrowsecurity AS rls,
 r.relforcerowsecurity AS force_rls,r.relpersistence AS persistence
FROM pg_class r JOIN pg_namespace n ON n.oid=r.relnamespace
WHERE n.nspname='public' AND r.relkind NOT IN ('i','I')
""")
COLUMN_ACLS = text("""
SELECT n.nspname,r.relname,a.attname,a.attacl
FROM pg_attribute a JOIN pg_class r ON r.oid=a.attrelid
JOIN pg_namespace n ON n.oid=r.relnamespace
WHERE a.attnum>0 AND NOT a.attisdropped AND cardinality(a.attacl)>0
 AND (n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') OR r.oid>=16384)
""")
RI_TRIGGERS = text("""
SELECT cn.nspname AS constraint_schema,cr.relname AS constraint_relation,k.conname AS constraint_name,
 n.nspname AS schema,r.relname AS relation,fn.nspname AS other_schema,fr.relname AS other_relation,
 pn.nspname AS function_schema,p.proname AS function,t.tgname AS name,t.tgtype AS type,t.tgenabled AS enabled,
 t.tgisinternal AS internal,t.tgdeferrable AS deferrable,t.tginitdeferred AS deferred,
 t.tgparentid AS parent,t.tgnargs AS nargs,cardinality(t.tgattr::int2[]) AS attributes,
 t.tgqual IS NULL AS noqual,octet_length(t.tgargs) AS argbytes,
 t.tgoldtable AS oldtable,t.tgnewtable AS newtable,
 t.tgconstrindid=k.conindid AS index_matches
FROM pg_trigger t JOIN pg_class r ON r.oid=t.tgrelid
JOIN pg_namespace n ON n.oid=r.relnamespace
LEFT JOIN pg_constraint k ON k.oid=t.tgconstraint
LEFT JOIN pg_class cr ON cr.oid=k.conrelid LEFT JOIN pg_namespace cn ON cn.oid=cr.relnamespace
LEFT JOIN pg_class fr ON fr.oid=t.tgconstrrelid LEFT JOIN pg_namespace fn ON fn.oid=fr.relnamespace
JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace pn ON pn.oid=p.pronamespace
WHERE t.tgisinternal AND (n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') OR r.oid>=16384)
""")


def all_tables(metadata):
    tables=list(metadata.tables.values())
    # Explicit Alembic marker definition, never reflected as an expectation.
    from sqlalchemy import MetaData
    tables.append(Table('alembic_version',MetaData(),Column('version_num',String(32),primary_key=True,autoincrement=False)))
    if any(t.schema not in (None,'public') for t in tables):c.stop()
    return tables


def sequence_column(table, col):
    if col.identity is not None:return 'i'
    if col is table.autoincrement_column and col.server_default is None and col.computed is None:
        if not isinstance(col.type,Integer):c.stop()
        if col.default is not None and getattr(col.default,'is_sequence',False):c.stop()
        return 'a'
    return None


def sequences_expected(metadata):
    result=[]
    for table in metadata.tables.values():
        for col in table.columns:
            attachment=sequence_column(table,col)
            if attachment is None:continue
            name=f'{table.name}_{col.name}_seq'
            if len(name.encode())>63:c.stop()
            typename,bits=('int8',64) if isinstance(col.type,BigInteger) else ('int2',16) if isinstance(col.type,SmallInteger) else ('int4',32) if isinstance(col.type,Integer) else (None,None)
            if typename is None:c.stop()
            identity=col.identity
            increment=identity.increment if identity is not None and identity.increment is not None else 1
            if not isinstance(increment,int) or increment==0:c.stop()
            minimum=1 if increment>0 else -(2**(bits-1))
            maximum=2**(bits-1)-1 if increment>0 else -1
            if identity is not None:
                if identity.minvalue is not None:minimum=identity.minvalue
                if identity.maxvalue is not None:maximum=identity.maxvalue
                if any(value not in (None,False) for opts in identity.dialect_options.values() for value in dict(opts).values()):c.stop()
            start=minimum if increment>0 else maximum
            if identity is not None and identity.start is not None:start=identity.start
            result.append(dict(schema='public',name=name,type_schema='pg_catalog',type_name=typename,
                               start=start,increment=increment,minimum=minimum,maximum=maximum,
                               cache=identity.cache if identity is not None and identity.cache is not None else 1,
                               cycle=bool(identity.cycle) if identity is not None else False,
                               attachments=[f'public.{table.name}.{col.name}:{attachment}']))
    # Authoritative MRN_SEQUENCE_DDL: bigint START 1 INCREMENT 1, no OWNED BY.
    from src.patient_identity_db import MRN_SEQUENCE_DDL
    if MRN_SEQUENCE_DDL!='CREATE SEQUENCE patient_mrn_seq START WITH 1 INCREMENT BY 1':c.stop()
    result.append(dict(schema='public',name='patient_mrn_seq',type_schema='pg_catalog',type_name='int8',
                       start=1,increment=1,minimum=1,maximum=2**63-1,cache=1,cycle=False,attachments=[]))
    return result


def exact_rows(rows, expected, key):
    if len(rows)!=len(expected):c.stop()
    actual={tuple(row[k] for k in key):row for row in rows}
    if len(actual)!=len(rows):c.stop()
    for item in expected:
        row=actual.get(tuple(item[k] for k in key))
        if row is None or any(row.get(k)!=v for k,v in item.items()):c.stop()


def default_signature(source, col, types):
    if source is None:return None
    # Distinct typed constants; never remove arbitrary casts or normalize SQL
    # inside string literals. Only current, source-supported defaults accepted.
    tokens=c.Expression(source,types).tokens
    if tokens in (['now','(',')'],['pg_catalog','.','now','(',')']):return ('now',)
    # PostgreSQL can expose the destination JSON assignment coercion around a
    # source JSONB literal. Preserve the inner cast and literal exactly; allow
    # only the actual column's destination cast, never arbitrary coercions.
    from sqlalchemy.dialects import postgresql
    destination=str(col.type.compile(dialect=postgresql.dialect())).lower()
    if destination in ('json','jsonb'):
        if tokens.count('(')>c.MAX_EXPRESSION_DEPTH:c.stop()
        def ungroup(parts):
            while parts and parts[0]=='(' and parts[-1]==')':
                depth=0
                for i,part in enumerate(parts):
                    if part=='(':depth+=1
                    elif part==')':depth-=1
                    if depth==0:break
                if i!=len(parts)-1:break
                parts=parts[1:-1]
            return parts
        parts=ungroup(tokens)
        if len(parts)>3 and parts[-2:]==['::',destination]:parts=ungroup(parts[:-2])
        if len(parts)==3 and isinstance(parts[0],tuple) and parts[0][0]=='string' and parts[1:]==['::','jsonb']:
            return ('jsonb',parts[0][1])
    parser=c.Expression(source,types)
    node=parser.parse()
    enum=types.get(col.name)
    if isinstance(enum,c.EnumType):
        if node[0]=='enum_literal':
            if node[1]!=enum.name:c.stop()
            node=('string',node[2])
        if node[0]!='string' or node[1] not in enum.labels:c.stop()
        return ('enum',enum.schema,enum.name,node[1])
    if node[0] not in ('string','number','true','false','null'):c.stop()
    return node


def serial_default(source, sequence):
    if not isinstance(source,str):c.stop()
    tokens=c.Expression(source).tokens
    if tokens[:2]==['pg_catalog','.']:tokens=tokens[2:]
    if len(tokens)!=6 or tokens[0:2]!=['nextval','('] or tokens[3:]!=['::','regclass',')']:c.stop()
    literal=tokens[2]
    if literal not in (('string',sequence),('string','public.'+sequence)):c.stop()


def verify_columns(rows,metadata):
    tables=all_tables(metadata)
    expected={(t.name,col.name):(t,col) for t in tables for col in t.columns}
    if len(rows)!=len(expected) or len({(r['relation'],r['name']) for r in rows})!=len(rows):c.stop()
    for row in rows:
        if row['schema']!='public' or (row['relation'],row['name']) not in expected:c.stop()
        if row['identity'] not in ('','a','d') or row['generated'] not in ('','s','v'):c.stop()
        table,col=expected[row['relation'],row['name']]
        if row['nullable']!=col.nullable:c.stop()
        if table.name=='alembic_version' and (row['type_schema'],row['type_name'])!=('pg_catalog','varchar'):c.stop()
        types=c.column_types(table)
        enum=types[col.name]
        if isinstance(enum,c.EnumType):
            if (row['type_schema'],row['type_name'],tuple(row['labels']))!=(enum.schema,enum.name,enum.labels):c.stop()
        elif row['labels']:c.stop()
        generated=col.computed
        identity=col.identity
        if generated is not None:
            if generated.persisted not in (True,False):c.stop()
            mode='s' if generated.persisted else 'v'
            if row['generated']!=mode or row['identity'] or c.expression(row['expression'],types)!=c.expression(str(generated.sqltext),types):c.stop()
        elif row['generated']:c.stop()
        elif identity is not None:
            if row['identity']!=('a' if identity.always else 'd') or row['expression'] is not None:c.stop()
        else:
            if row['identity']:c.stop()
            if sequence_column(table,col)=='a':serial_default(row['expression'],f'{table.name}_{col.name}_seq')
            else:
                arg=None if col.server_default is None else col.server_default.arg
                expected_default=None if arg is None else arg if isinstance(arg,str) else c.compiled(arg)
                if default_signature(row['expression'],col,types)!=default_signature(expected_default,col,types):c.stop()


def ri_expected(metadata,constraints):
    # Observed names are used only to bind a fully verified constraint to its
    # triggers. Required tables/actions/deferral and functions come from source.
    c.verify_constraints(constraints,metadata)
    result=[]
    actions={'a':'noaction','r':'restrict','c':'cascade','n':'setnull','d':'setdefault'}
    for item in c.constraints_expected(metadata):
        if item['kind']!='f':continue
        matches=[r for r in constraints if r['kind']=='f'
                 and all(r.get(key)==item[key] for key in ('schema','relation','foreign_schema','foreign_relation','delete','update','match','deferrable','deferred'))
                 and tuple(r['columns'])==item['columns'] and tuple(r['foreign_columns'])==item['foreign_columns']
                 and (item['name'] is None or r['name']==item['name'])]
        if len(matches)!=1:c.stop()
        common=dict(constraint_schema='public',constraint_relation=item['relation'],constraint_name=matches[0]['name'],
                    function_schema='pg_catalog',enabled='O',internal=True,parent=0,nargs=0,attributes=0,
                    noqual=True,argbytes=0,oldtable=None,newtable=None,index_matches=True)
        for event,typ in [('ins',5),('upd',17)]:
            result.append(dict(common,schema='public',relation=item['relation'],other_schema=item['foreign_schema'],other_relation=item['foreign_relation'],
                               function='RI_FKey_check_'+event,type=typ,deferrable=item['deferrable'],deferred=item['deferred']))
        for event,action,typ in [('del',item['delete'],9),('upd',item['update'],17)]:
            deferred=action=='a' and item['deferrable']
            result.append(dict(common,schema=item['foreign_schema'],relation=item['foreign_relation'],other_schema='public',other_relation=item['relation'],
                               function='RI_FKey_'+actions[action]+'_'+event,type=typ,deferrable=deferred,deferred=deferred and item['deferred']))
    return result


def verify_ri(rows,metadata,constraints):
    expected=ri_expected(metadata,constraints)
    inspected=[]
    for row in rows:
        row=dict(row)
        # Preserve PostgreSQL's action-before-check naming order for self-FKs;
        # accept generated numeric suffixes without pinning catalog OIDs.
        name=row.pop('name',None)
        prefix='c' if row.get('function','').startswith('RI_FKey_check_') else 'a'
        if not isinstance(name,str) or not re.fullmatch('RI_ConstraintTrigger_'+prefix+r'_[0-9]+',name):c.stop()
        inspected.append(row)
    rows=inspected
    # Compare complete multisets: generated names/OIDs are deliberately absent.
    keys=tuple(expected[0]) if expected else ()
    if not expected:
        if rows:c.stop()
        return
    if any(set(row)!=set(keys) for row in rows):c.stop()
    if Counter(tuple(r[k] for k in keys) for r in rows)!=Counter(tuple(r[k] for k in keys) for r in expected):c.stop()


def verify_behavior(connection,metadata,constraints):
    # Enabled origin-mode triggers are insufficient if this session suppresses
    # them. String deparsing is reviewed only with standard SQL string behavior.
    if [dict(r) for r in connection.execute(GUARD_SETTINGS).mappings().all()]!=[dict(replication_role='origin',standard_strings='on')]:c.stop()
    verify_columns(connection.execute(COLUMNS).mappings().all(),metadata)
    sequences=sequences_expected(metadata)
    exact_rows(connection.execute(SEQUENCES).mappings().all(),sequences,('schema','name'))
    # Fixed approved Linux target owner contract; never adopt catalog ownership.
    owner='medinexus_db002_owner'
    expected=[dict(schema='public',name=t.name,kind='r',owner=owner,rls=False,force_rls=False,persistence='p') for t in all_tables(metadata)]
    expected += [dict(schema='public',name=s['name'],kind='S',owner=owner,rls=False,force_rls=False,persistence='p') for s in sequences]
    exact_rows(connection.execute(RELATIONS).mappings().all(),expected,('schema','name'))
    if connection.execute(COLUMN_ACLS).all():c.stop()
    verify_ri(connection.execute(RI_TRIGGERS).mappings().all(),metadata,constraints)
