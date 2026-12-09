"""CLOUD-005D.1: synthetic catalogs only; never connect or inspect Docker."""
from copy import deepcopy
import pytest
from sqlalchemy import MetaData,Table,Column,Integer,String,CheckConstraint,Index,ForeignKey,UniqueConstraint
from scripts import linux_schema_catalog as c
from src.schema_registry import current_metadata,validated_module_ddl


def metadata():
    m=MetaData()
    t=Table('probe',m,Column('id',Integer,primary_key=True),Column('score',Integer,nullable=False),Column('status',String(20)),
            CheckConstraint("score > 0 AND status IN ('ACTIVE','PENDING')",name='ck_probe'),UniqueConstraint('score',name='uq_score'))
    Table('child',m,Column('id',Integer,primary_key=True),Column('parent_id',Integer,ForeignKey('probe.id',ondelete='RESTRICT')))
    Index('ix_probe',t.c.score,t.c.id,unique=True,postgresql_where=t.c.score>0)
    return m


def constraint_rows(m):
    rows=[]
    for item in c.constraints_expected(m):
        row=dict(item)
        row.setdefault('columns',());row.setdefault('foreign_columns',());row.setdefault('expression',None);row.setdefault('backing_index',None)
        if row['kind']=='c':row['columns']=tuple(sorted(c.references(item['expression'])));row['expression']=str(next(x.sqltext for x in m.tables[row['relation']].constraints if x.name==row['name']))
        if row['name'] is None:row['name']=row['relation']+'_'+('_'.join(row['columns'])+'_key' if row['kind']=='u' else 'pkey' if row['kind']=='p' else '_'.join(row['columns'])+'_fkey')
        if row['kind'] in ('p','u'):row['backing_index']=row['name']
        rows.append(row)
    return rows


def index_rows(m,backing):
    rows=[]
    explicit={i.name:i for t in m.tables.values() for i in t.indexes}
    for name,relation,keys,unique,primary,immediate,predicate,types in c.index_expected(m,backing):
        expressions=[c.compiled(e) for e in explicit[name].expressions] if name in explicit else [x[1] for x in keys]
        pred=c.compiled(explicit[name].dialect_options['postgresql']['where']) if predicate is not None else None
        tnames=[types[k[1]] if k[0]=='column' else 'text' for k in keys]
        rows.append(dict(schema='public',relation=relation,name=name,method='btree',unique=unique,primary=primary,exclusion=False,valid=True,ready=True,live=True,immediate=immediate,nulls_not_distinct=False,key_count=len(keys),total_count=len(keys),keys=expressions,options=[0]*len(keys),opclasses=['pg_catalog.'+c.opclass(t)+':true' for t in tnames],collations=['pg_catalog.default' if t in ('varchar','text') else '' for t in tnames],predicate=pred,storage=None,tablespace=0,checkxmin=False,index_kind='i'))
    return rows


@pytest.fixture
def catalogs():
    m=metadata();rows=constraint_rows(m);backing=c.verify_constraints(rows,m);indexes=index_rows(m,backing)
    return m,rows,backing,indexes


@pytest.mark.parametrize('change',['expression','missing','extra','columns','target','target_schema','delete','update','deferred','deferrable','validated','enforced','noinherit','relation','schema','kind','inherited','match','check_columns'])
def test_constraint_drift_rejected(catalogs,change):
    m,rows,_,_=catalogs
    check=next(r for r in rows if r['kind']=='c');fk=next(r for r in rows if r['kind']=='f')
    if change=='expression':check['expression']="score < 0 AND status IN ('ACTIVE','PENDING')"
    elif change=='missing':rows.remove(check)
    elif change=='extra':rows.append(deepcopy(check))
    elif change=='columns':fk['columns']=('id',)
    elif change=='check_columns':check['columns']=('id',)
    elif change=='target':fk['foreign_relation']='child'
    elif change=='target_schema':fk['foreign_schema']='unapproved'
    elif change in ('update','delete'):fk[change]='c'
    elif change in ('validated','enforced'):check[change]=False
    elif change in ('deferrable','deferred','noinherit'):check[change]=True
    elif change=='inherited':check[change]=1
    elif change=='match':fk[change]='f'
    elif change=='kind':check[change]='u'
    else:check[change]='unapproved'
    with pytest.raises(c.IntegrationSafetyError):c.verify_constraints(rows,m)


@pytest.mark.parametrize('change',['keys','order','predicate','unique','valid','ready','live','immediate','include','method','options','opclasses','collations','storage','tablespace','checkxmin','nulls','missing','extra','schema','relation','expression'])
def test_index_drift_rejected(catalogs,change):
    m,_,backing,rows=catalogs;row=next(r for r in rows if r['name']=='ix_probe')
    if change=='keys':row['keys']=['id','id']
    elif change=='order':row['keys']=list(reversed(row['keys']))
    elif change=='predicate':row['predicate']='score >= 0'
    elif change in ('unique','valid','ready','live','immediate'):row[change]=False
    elif change=='include':row['total_count']+=1;row['keys'].append('status')
    elif change=='method':row[change]='hash'
    elif change=='options':row[change]=[1,0]
    elif change=='opclasses':row[change]=['pg_catalog.int8_ops:true']*2
    elif change=='collations':row[change]=['pg_catalog.default']*2
    elif change=='storage':row[change]=['fillfactor=50']
    elif change=='tablespace':row[change]=99999
    elif change=='checkxmin':row[change]=True
    elif change=='nulls':row['nulls_not_distinct']=True
    elif change=='missing':rows.remove(row)
    elif change=='extra':rows.append(deepcopy(row))
    elif change=='expression':row['keys']=['lower(status)','id']
    else:row[change]='unapproved'
    with pytest.raises(c.IntegrationSafetyError):c.verify_indexes(rows,m,backing)


def test_correct_catalog_and_equivalent_supported_formatting(catalogs):
    m,rows,backing,indexes=catalogs
    check=next(r for r in rows if r['kind']=='c')
    check['expression']='(("score" > 0) AND ((status)::text = ANY (ARRAY[\'ACTIVE\'::text, \'PENDING\'::text])))'
    c.verify_constraints(rows,m)
    next(r for r in indexes if r['name']=='ix_probe')['predicate']=' ( ( "score" > 0 ) ) '
    c.verify_indexes(indexes,m,backing)


@pytest.mark.parametrize('source',["score > 0; SELECT 1","score::int8 > 0","status::unknown = 'ACTIVE'","evil(score) > 0","score + 0 > 0","score > 0 /* drift */","public.score > 0","score BETWEEN 0 AND",'"SCORE" > 0'])
def test_unsupported_or_ambiguous_definition_fails_closed(source):
    with pytest.raises(c.IntegrationSafetyError):c.expression(source,{'score':'integer','status':'varchar'})


def test_boolean_parentheses_literals_order_and_null_semantics():
    cols={'score':'integer','status':'varchar'}
    assert c.expression('score BETWEEN 0 AND 100',cols)==c.expression('(score>=0) AND (score<=100)',cols)
    assert c.expression("status NOT IN ('A','B')",cols)==c.expression("status <> ALL (ARRAY['A'::text,'B'::text])",cols)
    assert c.expression('NOT (score > 0 AND status IS NULL)',cols)!=c.expression('(NOT (score > 0)) AND status IS NULL',cols)
    assert c.expression("status='A B'",cols)!=c.expression("status='AB'",cols)


class Result:
    def __init__(self,rows):self.rows=rows
    def all(self):return self.rows
    def mappings(self):return self


class CatalogDB:
    def __init__(self,m,state,indexes=()):
        self.metadata=m;self.inventory=list(c.expected_inventory(m,state,indexes));self.constraints=constraint_rows(m);self.indexes=index_rows(m,c.verify_constraints(self.constraints,m))
        self.extensions=[('plpgsql','pg_catalog','1.0',False,'admin')]
        self.dependencies=[('pg_proc','plpgsql_call_handler',0),('pg_proc','plpgsql_inline_handler',0),('pg_proc','plpgsql_validator',0),('pg_language','plpgsql',0)]
    def execute(self,statement,parameters=None):
        if statement is c.INVENTORY:return Result(self.inventory)
        if statement is c.EXTENSIONS:return Result(self.extensions)
        if statement is c.DEPENDENCIES:return Result(self.dependencies)
        if statement is c.CONSTRAINTS:return Result(self.constraints)
        if statement is c.INDEXES:return Result(self.indexes)
        from test_linux_schema_behavior import SourceCatalog
        from scripts import linux_schema_behavior as behavior
        if any(statement is q for q in (behavior.GUARD_SETTINGS,behavior.COLUMNS,behavior.SEQUENCES,behavior.RELATIONS,behavior.COLUMN_ACLS,behavior.RI_TRIGGERS)):
            return SourceCatalog(m=self.metadata,constraints=self.constraints).execute(statement,parameters)
        pytest.fail('Unexpected catalog SQL')


@pytest.mark.parametrize('state',['empty','helper','installed'])
def test_expected_state_inventory_acceptance(catalogs,state):
    m,_,backing,indexes=catalogs;names=c.verify_indexes(indexes,m,backing)
    db=CatalogDB(m,state,names if state=='installed' else ())
    c.verify_inventory(db,m,state,'admin',names if state=='installed' else ())
    if state=='installed':c.verify_catalog(db,m,'admin')


@pytest.mark.parametrize('obj',[('','rogue','schema'),('elsewhere','rogue','r'),('db002_identity','rogue','routine'),('db002_identity','rogue','r'),('public','rogue','routine'),('public','rogue','v'),('public','rogue','m'),('public','rogue','S'),('public','rogue','p'),('public','rogue','type'),('public','rogue','i'),('public','rogue','trigger'),('','rogue','publication'),('','rogue','event_trigger'),('','99999','large_object'),('public','rogue','operator'),('public','rogue','policy'),('public','rogue','statistics'),('pg_catalog','rogue','routine')])
@pytest.mark.parametrize('state',['empty','helper','installed'])
def test_unexpected_objects_in_any_state_fail(catalogs,obj,state):
    m,_,backing,indexes=catalogs;names=c.verify_indexes(indexes,m,backing) if state=='installed' else set()
    db=CatalogDB(m,state,names);db.inventory.append(obj)
    with pytest.raises(c.IntegrationSafetyError):c.verify_inventory(db,m,state,'admin',names)


@pytest.mark.parametrize('change',['extension','version','dependency','missing','duplicate'])
def test_extension_allowlist_and_missing_inventory_fail(catalogs,change):
    m,*_=catalogs;db=CatalogDB(m,'helper')
    if change=='extension':db.extensions.append(('unexpected','pg_catalog','1.0',False,'admin'))
    elif change=='version':db.extensions[0]=('plpgsql','pg_catalog','2.0',False,'admin')
    elif change=='dependency':db.dependencies.append(('pg_proc','extra',0))
    elif change=='missing':db.inventory.pop()
    else:db.inventory.append(db.inventory[0])
    with pytest.raises(c.IntegrationSafetyError):c.verify_inventory(db,m,'helper','admin')


@pytest.mark.parametrize('query',[c.CONSTRAINTS,c.INDEXES,c.INVENTORY,c.EXTENSIONS,c.DEPENDENCIES])
def test_catalog_inspection_errors_never_become_empty(catalogs,query):
    m,_,backing,indexes=catalogs;names=c.verify_indexes(indexes,m,backing);db=CatalogDB(m,'installed',names);original=db.execute
    def execute(statement,parameters=None):
        if statement is query:raise RuntimeError('synthetic catalog unavailable')
        return original(statement,parameters)
    db.execute=execute
    with pytest.raises(RuntimeError):c.verify_catalog(db,m,'admin')


def test_all_current_frozen_metadata_definitions_are_supported():
    validated_module_ddl();m=current_metadata();rows=constraint_rows(m);backing=c.verify_constraints(rows,m)
    indexes=index_rows(m,backing);names=c.verify_indexes(indexes,m,backing)
    db=CatalogDB(m,'installed',names);c.verify_catalog(db,m,'admin')
    assert len(m.tables)==104 and len(names)>300


def test_inventory_sql_system_internal_and_extension_exceptions_are_bounded():
    sql=str(c.INVENTORY)
    assert "ns IN ('pg_catalog','information_schema','pg_toast') AND oid<16384" in sql
    assert 't.tgisinternal AND EXISTS' in sql and 'permitted_relations' in sql
    assert 'pg_foreign_data_wrapper' in sql and 'pg_transform' in sql and 'pg_rewrite' in sql
    assert "nspname NOT LIKE" not in sql


def test_reviewed_numeric_and_varchar_literal_coercions():
    cols={'score':'integer','status':'varchar'}
    assert c.expression('score > (0)::numeric',cols)==c.expression('score>0',cols)
    assert c.expression("status = ANY ((ARRAY['A'::character varying, 'B'::character varying])::text[])",cols)==c.expression("status IN ('A','B')",cols)
    with pytest.raises(c.IntegrationSafetyError):c.expression("score > '0.1'::integer",cols)


def test_unknown_metadata_options_fail_closed():
    m=metadata();next(x for x in m.tables['probe'].constraints if isinstance(x,UniqueConstraint)).dialect_options['postgresql']['nulls_not_distinct']=True
    with pytest.raises(c.IntegrationSafetyError):c.constraints_expected(m)
    m=metadata();m.tables['probe'].c.status.type.collation='C'
    with pytest.raises(c.IntegrationSafetyError):c.constraints_expected(m)


@pytest.mark.parametrize('attribute,value',[('deferrable',True),('deferred',True),('foreign_columns',('score',))])
def test_foreign_key_ancillary_semantics(catalogs,attribute,value):
    m,rows,_,_=catalogs;next(r for r in rows if r['kind']=='f')[attribute]=value
    with pytest.raises(c.IntegrationSafetyError):c.verify_constraints(rows,m)


def test_missing_expected_index_and_check_names_are_not_semantic_proof(catalogs):
    m,rows,backing,indexes=catalogs
    check=next(r for r in rows if r['kind']=='c');check['name']='replacement'
    with pytest.raises(c.IntegrationSafetyError):c.verify_constraints(rows,m)
    next(r for r in indexes if r['name']=='ix_probe')['name']='replacement'
    with pytest.raises(c.IntegrationSafetyError):c.verify_indexes(indexes,m,backing)
