"""CLOUD-005D.3: catalog rows only, with independently authored fixtures."""
from copy import deepcopy
from types import SimpleNamespace

import pytest
from sqlalchemy import (MetaData, Table, Column, Integer, BigInteger, String, Boolean,
                        DateTime, JSON, Identity, Computed, ForeignKey, text)
from sqlalchemy.dialects import postgresql
from scripts import linux_schema_catalog as c, linux_schema_behavior as b
from src.schema_registry import current_metadata


class Result:
    def __init__(self,rows):self.rows=rows
    def all(self):return self.rows
    def mappings(self):return self


class SourceCatalog:
    """Supplement old full-metadata consistency tests; manual fixture below is
    independent of expectation builders and tests catalog representation too."""
    def __init__(self,m,constraints):
        self.settings=[dict(replication_role='origin',standard_strings='on')]
        self.columns=[]
        for t in b.all_tables(m):
            for col in t.columns:
                default=col.server_default
                if col.computed is not None:expr=str(col.computed.sqltext)
                elif col.identity is not None:expr=None
                elif b.sequence_column(t,col)=='a':expr=f"nextval('{t.name}_{col.name}_seq'::regclass)"
                elif default is None:expr=None
                else:expr=default.arg if isinstance(default.arg,str) else c.compiled(default.arg)
                enum=getattr(col.type,'enums',None)
                self.columns.append(dict(schema='public',relation=t.name,name=col.name,identity=('a' if col.identity.always else 'd') if col.identity is not None else '',generated=('s' if col.computed.persisted else 'v') if col.computed is not None else '',expression=expr,type_schema='public' if enum else 'pg_catalog',type_name=col.type.name if enum else ('varchar' if isinstance(col.type,String) else 'int4'),labels=enum or []))
        self.sequences=b.sequences_expected(m)
        self.relations=[dict(schema='public',name=t.name,kind='r',owner='medinexus_db002_owner',rls=False,force_rls=False,persistence='p') for t in b.all_tables(m)]
        self.relations += [dict(schema='public',name=s['name'],kind='S',owner='medinexus_db002_owner',rls=False,force_rls=False,persistence='p') for s in self.sequences]
        self.acls=[];self.triggers=b.ri_expected(m,constraints)
        for row in self.columns:
            row['nullable']=next(col.nullable for t in b.all_tables(m) for col in t.columns if t.name==row['relation'] and col.name==row['name'])
        for i,row in enumerate(self.triggers):
            row['name']='RI_ConstraintTrigger_'+('c' if row['function'].startswith('RI_FKey_check_') else 'a')+'_'+str(i+1)
    def execute(self,query,params=None):
        for statement,rows in [(b.GUARD_SETTINGS,self.settings),(b.COLUMNS,self.columns),(b.SEQUENCES,self.sequences),(b.RELATIONS,self.relations),(b.COLUMN_ACLS,self.acls),(b.RI_TRIGGERS,self.triggers)]:
            if query is statement:return Result(rows)
        raise AssertionError('Unexpected query')


@pytest.fixture
def manual():
    m=MetaData()
    Table('probe',m,Column('id',Integer,primary_key=True),
          Column('status',postgresql.ENUM('A','B',name='probe_status')),
          Column('count',Integer,server_default=text('1')),
          Column('stamp',DateTime(timezone=True),server_default=text('now()')),
          Column('flag',Boolean,server_default=text('false')),
          Column('payload',JSON,server_default=text("'{}'::jsonb")),
          Column('derived',Integer,Computed('count',persisted=True)))
    Table('child',m,Column('id',BigInteger,Identity(start=7,increment=3,maxvalue=100,cache=2),primary_key=True),
          Column('parent_id',Integer,ForeignKey('probe.id',name='fk_child_parent',ondelete='RESTRICT',onupdate='CASCADE')))
    # Constraint identity rows are checked by the existing independent suite;
    # derive only their catalog names here, not behavior/RI expectations.
    from test_linux_schema_catalog import constraint_rows
    constraints=constraint_rows(m)
    db=SourceCatalog(m,constraints)
    db.columns=[]
    for rel,name,identity,generated,expr,type_schema,type_name,labels in [
        ('probe','id','','',"nextval('public.probe_id_seq'::regclass)",'pg_catalog','int4',[]),
        ('probe','status','','',None,'public','probe_status',['A','B']),
        ('probe','count','','','1','pg_catalog','int4',[]),
        ('probe','stamp','','','now()','pg_catalog','timestamptz',[]),
        ('probe','flag','','','false','pg_catalog','bool',[]),
        ('probe','payload','','',"'{}'::jsonb",'pg_catalog','json',[]),
        ('probe','derived','','s','count','pg_catalog','int4',[]),
        ('child','id','d','',None,'pg_catalog','int8',[]),
        ('child','parent_id','','',None,'pg_catalog','int4',[]),
        ('alembic_version','version_num','','',None,'pg_catalog','varchar',[])]:
        db.columns.append(dict(schema='public',relation=rel,name=name,identity=identity,generated=generated,expression=expr,type_schema=type_schema,type_name=type_name,labels=labels))
    for row in db.columns:row['nullable']=row['name']!='id' and row['relation']!='alembic_version'
    db.sequences=[
        dict(schema='public',name='probe_id_seq',type_schema='pg_catalog',type_name='int4',start=1,increment=1,minimum=1,maximum=2147483647,cache=1,cycle=False,attachments=['public.probe.id:a']),
        dict(schema='public',name='child_id_seq',type_schema='pg_catalog',type_name='int8',start=7,increment=3,minimum=1,maximum=100,cache=2,cycle=False,attachments=['public.child.id:i']),
        dict(schema='public',name='patient_mrn_seq',type_schema='pg_catalog',type_name='int8',start=1,increment=1,minimum=1,maximum=9223372036854775807,cache=1,cycle=False,attachments=[])]
    db.triggers=[]
    for rel,other,func,typ in [('child','probe','RI_FKey_check_ins',5),('child','probe','RI_FKey_check_upd',17),('probe','child','RI_FKey_restrict_del',9),('probe','child','RI_FKey_cascade_upd',17)]:
        db.triggers.append(dict(constraint_schema='public',constraint_relation='child',constraint_name='fk_child_parent',schema='public',relation=rel,other_schema='public',other_relation=other,function_schema='pg_catalog',function=func,type=typ,enabled='O',internal=True,deferrable=False,deferred=False,parent=0,nargs=0,attributes=0,noqual=True,argbytes=0,oldtable=None,newtable=None,index_matches=True))
    for i,row in enumerate(db.triggers):row['name']='RI_ConstraintTrigger_'+('c' if row['function'].startswith('RI_FKey_check_') else 'a')+'_'+str(i+1)
    return m,constraints,db


def verify(manual):
    m,constraints,db=manual;b.verify_behavior(db,m,constraints)


def test_independent_positive_catalog(manual):verify(manual)


@pytest.mark.parametrize('name,changes',[
    ('status',{'expression':"'A'::probe_status"}), # unexpected default, not Python default
    ('status',{'generated':'s','expression':"'A'::probe_status"}),
    ('status',{'identity':'d'}),
    ('derived',{'generated':'v'}),('derived',{'expression':'id'}),
    ('id',{'identity':'a'}),('id',{'expression':"nextval('child_id_seq'::regclass)"}),
    ('count',{'expression':'2'}),('stamp',{'expression':'transaction_timestamp()'}),
    ('payload',{'expression':"'[]'::jsonb"}),('flag',{'expression':'true'}),
    ('status',{'labels':['B','A']}),('status',{'type_schema':'other'}),('status',{'type_name':'wrong'}),('status',{'nullable':False})])
def test_column_drift(manual,name,changes):
    row=next(r for r in manual[2].columns if r['relation']=='probe' and r['name']==name);row.update(changes)
    with pytest.raises(c.IntegrationSafetyError):verify(manual)


@pytest.mark.parametrize('field,value',[('start',8),('increment',1),('minimum',0),('maximum',101),('cache',1),('cycle',True),('type_name','int4'),('type_schema','public'),('attachments',[]),('attachments',['public.probe.id:i']),('attachments',['public.child.id:a']),('attachments',['public.child.id:i','public.probe.id:a'])])
def test_sequence_drift(manual,field,value):
    manual[2].sequences[1][field]=value
    with pytest.raises(c.IntegrationSafetyError):verify(manual)


def test_sequence_runtime_state_is_not_structural(manual):
    manual[2].sequences[1].update(last_value=999,is_called=True)
    verify(manual)
    assert 'last_value' not in str(b.SEQUENCES) and 'is_called' not in str(b.SEQUENCES)


def test_sequence_dependency_catalog_char_is_cast_before_concatenation():
    # pg_depend.deptype is PostgreSQL internal "char". An implicit text ||
    # "char" operand is ambiguous natively (42725), unlike synthetic row mocks.
    sql=str(b.SEQUENCES)
    assert "a.attname||':'||d.deptype::text" in sql
    assert "d.deptype IN ('a','i')" in sql


@pytest.mark.parametrize('field,value',[('name','RI_ConstraintTrigger_a_123'),('name','arbitrary'),('enabled','D'),('enabled','R'),('enabled','A'),('relation','probe'),('other_relation','child'),('constraint_name','wrong'),('constraint_relation','probe'),('function','RI_FKey_check_upd'),('function_schema','public'),('internal',False),('type',7),('deferrable',True),('deferred',True),('parent',42),('nargs',1),('attributes',1),('noqual',False),('argbytes',1),('oldtable','old'),('newtable','new'),('index_matches',False)])
def test_ri_trigger_drift(manual,field,value):
    manual[2].triggers[0][field]=value
    with pytest.raises(c.IntegrationSafetyError):verify(manual)


@pytest.mark.parametrize('change',['missing','duplicate','extra'])
def test_ri_trigger_cardinality(manual,change):
    rows=manual[2].triggers
    if change=='missing':rows.pop()
    else:rows.append(deepcopy(rows[0]))
    with pytest.raises(c.IntegrationSafetyError):verify(manual)


@pytest.mark.parametrize('relation,column,grant',[
    ('alembic_version','version_num','medinexus_db002_test=w/medinexus_db002_owner'),
    ('probe','status','=r/medinexus_db002_owner'),('probe','status','rogue=r*/medinexus_db002_owner'),
    ('probe','status','medinexus_db002_test=a/medinexus_db002_owner'),
    ('probe','status','medinexus_db002_test=x/medinexus_db002_owner')])
def test_any_column_grants_rejected(manual,relation,column,grant):
    manual[2].acls=[('public',relation,column,[grant])]
    with pytest.raises(c.IntegrationSafetyError):verify(manual)


@pytest.mark.parametrize('field,value',[('rls',True),('force_rls',True),('persistence','u'),('persistence','t'),('owner','rogue'),('kind','p')])
def test_relation_behavior(manual,field,value):
    manual[2].relations[0][field]=value
    with pytest.raises(c.IntegrationSafetyError):verify(manual)


@pytest.mark.parametrize('query',[b.GUARD_SETTINGS,b.COLUMNS,b.SEQUENCES,b.RELATIONS,b.COLUMN_ACLS,b.RI_TRIGGERS])
def test_inspection_failure_propagates(manual,query):
    db=manual[2];original=db.execute
    def execute(statement,*args):
        if statement is query:raise RuntimeError('synthetic inspection failure')
        return original(statement,*args)
    db.execute=execute
    with pytest.raises(RuntimeError):verify(manual)


@pytest.mark.parametrize('source',[
    "status = ANY (ARRAY['A'::probe_status,'B'::probe_status])",
    "status = ANY ((ARRAY['A','B'])::public.probe_status[])",
    'status IN (\'A\'::"probe_status",\'B\'::public.probe_status)'])
def test_supported_enum_casts(source):
    cols={'status':c.EnumType('probe_status',['A','B'])}
    assert c.expression(source,cols)==c.expression("status IN ('A','B')",cols)


@pytest.mark.parametrize('source',[
    "status = ANY (ARRAY['A'::wrong,'B'::wrong])",
    "status = ANY (ARRAY['A'::other.probe_status,'B'::other.probe_status])",
    "status = 'C'::probe_status", "status::text='A'", "status = 'A'::text::probe_status::text",
    "status = 'A'::\"PROBE_STATUS\"", "status = 'A'::second_status"])
def test_enum_type_and_semantic_drift(source):
    cols={'status':c.EnumType('probe_status',['A','B']),'other':c.EnumType('second_status',['A','B'])}
    with pytest.raises(c.IntegrationSafetyError):c.expression(source,cols)


@pytest.mark.parametrize('source',[
    ' '*c.MAX_EXPRESSION_LENGTH+'a=1',
    '('* (c.MAX_EXPRESSION_DEPTH+1)+'a=1'+')'*(c.MAX_EXPRESSION_DEPTH+1),
    'NOT '* (c.MAX_EXPRESSION_DEPTH+1)+'a=1',
    'a=1 OR '*1100+'a=1'])
def test_expression_limits_controlled(source):
    with pytest.raises(c.IntegrationSafetyError):c.expression(source,{'a':'integer'})


def test_current_metadata_defaults_and_identity_supported():
    from test_linux_schema_catalog import constraint_rows
    m=current_metadata();constraints=constraint_rows(m);db=SourceCatalog(m,constraints)
    b.verify_behavior(db,m,constraints)


def test_behavior_layer_mandatory(monkeypatch):
    from test_linux_schema_catalog import CatalogDB,metadata,constraint_rows,index_rows
    m=metadata();rows=constraint_rows(m);back=c.verify_constraints(rows,m)
    names=c.verify_indexes(index_rows(m,back),m,back);db=CatalogDB(m,'installed',names)
    def fail(*_):raise c.IntegrationSafetyError('behavior mandatory')
    monkeypatch.setattr(b,'verify_behavior',fail)
    with pytest.raises(c.IntegrationSafetyError,match='behavior mandatory'):c.verify_catalog(db,m,'admin')


def test_statistics_inventory_present():
    assert 'pg_statistic_ext' in str(c.INVENTORY)


def test_current_appointment_enum_catalog_forms():
    from test_linux_schema_catalog import constraint_rows,index_rows
    m=current_metadata();rows=constraint_rows(m)
    ck=next(r for r in rows if r['name']=='ck_appointments_active_canonical_slot')
    for label in ('REQUESTED','CONFIRMED','REJECTED','CANCELLED','COMPLETED','NO_SHOW'):
        ck['expression']=ck['expression'].replace("'"+label+"'","'"+label+"'::appointment_status_enum")
    backing=c.verify_constraints(rows,m);indexes=index_rows(m,backing)
    next(r for r in indexes if r['name']=='uq_appointments_active_doctor_start')['predicate']="status = ANY (ARRAY['REQUESTED'::appointment_status_enum,'CONFIRMED'::public.appointment_status_enum])"
    c.verify_indexes(indexes,m,backing)


def test_expected_generated_identity_modes_and_python_default(manual):
    m,_,db=manual
    # Python-side defaults never become expected server defaults.
    m.tables['probe'].c.status.default=SimpleNamespace(is_sequence=False,arg='A')
    verify(manual)
    m.tables['child'].c.id.identity.always=True
    next(r for r in db.columns if r['relation']=='child' and r['name']=='id')['identity']='a'
    m.tables['probe'].c.derived.computed.persisted=False
    next(r for r in db.columns if r['name']=='derived')['generated']='v'
    verify(manual)


def test_generated_default_unsupported_forms_fail_closed(manual):
    m,_,_=manual
    m.tables['probe'].c.derived.computed.persisted=None
    with pytest.raises(c.IntegrationSafetyError):verify(manual)


def test_deferred_ri_actions_follow_source(manual):
    m,constraints,db=manual
    fk=next(iter(m.tables['child'].foreign_key_constraints))
    fk.deferrable=True;fk.initially='DEFERRED'
    constraint=next(r for r in constraints if r['kind']=='f');constraint.update(deferrable=True,deferred=True)
    # Restrict/cascade action triggers stay immediate, even for deferred FKs.
    for row in db.triggers:
        if row['function'].startswith('RI_FKey_check_'):row.update(deferrable=True,deferred=True)
    verify(manual)


@pytest.mark.parametrize('change',[{'replication_role':'replica'},{'replication_role':'local'},{'standard_strings':'off'}])
def test_trigger_session_mode_must_enforce_origin(manual,change):
    manual[2].settings[0].update(change)
    with pytest.raises(c.IntegrationSafetyError):verify(manual)


@pytest.mark.parametrize('attribute',['columns','sequences','relations'])
@pytest.mark.parametrize('change',['missing','duplicate'])
def test_behavior_inventory_exact(manual,attribute,change):
    rows=getattr(manual[2],attribute)
    if change=='missing':rows.pop()
    else:rows.append(deepcopy(rows[0]))
    with pytest.raises(c.IntegrationSafetyError):verify(manual)


@pytest.mark.parametrize('field',['identity','generated'])
def test_unknown_generation_state_fails_closed(manual,field):
    manual[2].columns[0][field]=None
    with pytest.raises(c.IntegrationSafetyError):verify(manual)


def test_explicit_json_destination_coercion(manual):
    row=next(r for r in manual[2].columns if r['name']=='payload')
    row['expression']="('{}'::jsonb)::json"
    verify(manual)
    row['expression']="('[]'::jsonb)::json"
    with pytest.raises(c.IntegrationSafetyError):verify(manual)
