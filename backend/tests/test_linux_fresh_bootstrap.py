"""Offline CLOUD-005C proof: synthetic private files, mock DBs and SQLite only."""

from contextlib import nullcontext
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from sqlalchemy import Column, Integer, String, MetaData, Table, create_engine, event, inspect, text, Float, REAL
from sqlalchemy.dialects import postgresql
from sqlalchemy.pool import StaticPool

from scripts import linux_fresh_bootstrap as fresh
from scripts import bootstrap_fresh_db as base
from test_linux_disposable_harness import profile, Database, Result as BaseResult  # noqa: F401
from test_fresh_db_bootstrap import DB002Connection, EmptyDatabaseConnection
import linux_disposable_target as fixture_target


class Result(BaseResult):
    def scalars(self):
        return self


@pytest.fixture
def prepared(profile, tmp_path, monkeypatch):
    file = tmp_path / "profile.json"
    file.write_text(json.dumps(profile, indent=2)); file.chmod(0o600)
    values = {"PYTHON_DOTENV_DISABLED": "1", "HMS_DISPOSABLE_LAB_PROFILE": "linux_docker",
              "HMS_LINUX_DISPOSABLE_APPROVED": "1", "HMS_LINUX_DISPOSABLE_PROFILE_FILE": str(file),
              "HMS_LINUX_DISPOSABLE_PROFILE_SHA256": hashlib.sha256(file.read_bytes()).hexdigest(),
              "HMS_LINUX_FRESH_BOOTSTRAP": "1"}
    for kind in ("admin", "owner", "test"):
        passfile = tmp_path / (kind + ".pgpass")
        passfile.write_text("synthetic-only"); passfile.chmod(0o600)
        values["HMS_LINUX_" + kind.upper() + "_PASSFILE"] = str(passfile)
    monkeypatch.setattr(fresh, "verify_container", lambda _p: None)
    monkeypatch.setattr(fresh, "verify_forwarding", lambda _p: None)
    monkeypatch.setattr(fresh, "create_engine", lambda *_a, **_k: pytest.fail("Unexpected real engine"))
    url = f"postgresql+psycopg://{profile['owner_role']}@127.0.0.1:25432/{profile['database']}"
    settings = fresh.require_settings("schema", values, url)
    return settings, values, url


@pytest.mark.parametrize("changes", [
    {"HMS_LINUX_FRESH_BOOTSTRAP": ""}, {"HMS_LINUX_HELPER_INSTALL": "1"},
    {"PYTHON_DOTENV_DISABLED": "0"}, {"HMS_DATABASE_URL": "untrusted"},
    {"HMS_LINUX_DISPOSABLE_APPROVED": ""}, {"HMS_LINUX_DISPOSABLE_PROFILE_SHA256": "0"*64},
    {"HMS_LINUX_DISPOSABLE_PROFILE_FILE": "/absent/profile.json"},
    {"HMS_DB002_FRESH_BOOTSTRAP": "1"}, {"HMS_DB003_GUARDED_UPGRADE": "1"},
    {"HMS_QA010B_PROVISION": "1"}, {"HMS_INT001A_PERSISTED": "1"},
    {"PGOPTIONS": "untrusted"}, {"PGPASSFILE": "/untrusted"},
    {"HMS_LINUX_OWNER_PASSFILE": "/absent/owner.pgpass"},
])
def test_authorization_and_environment_fail_before_engine(prepared, changes):
    _settings, values, url = prepared
    with pytest.raises((fresh.IntegrationSafetyError, OSError)):
        fresh.bootstrap_linux(url, {**values, **changes})


def test_hash_pins_actual_bytes_and_profile_revalidated_at_boundary(prepared):
    settings, values, url = prepared
    file = settings.profile_path
    file.write_bytes(file.read_bytes().replace(b"\n", b"\r\n"))
    with pytest.raises(fresh.IntegrationSafetyError, match="hash"):
        fresh.require_settings("schema", values, url)
    with pytest.raises(fresh.IntegrationSafetyError, match="changed"):
        fresh.revalidate(settings)


@pytest.mark.parametrize("field,value", [("database","medinexus_cloud"), ("host_port",15432),
    ("container_name","medinexus-cloud-db"), ("volume_name","medinexus-cloud-pgdata"),
    ("owner_role","postgres")])
def test_application_target_never_accepted_even_with_updated_hash(prepared, field, value):
    settings, values, url = prepared
    file = settings.profile_path
    file.write_text(json.dumps({**settings.profile, field:value}))
    values["HMS_LINUX_DISPOSABLE_PROFILE_SHA256"] = hashlib.sha256(file.read_bytes()).hexdigest()
    with pytest.raises(fresh.IntegrationSafetyError): fresh.require_settings("schema", values, url)


def test_owner_url_passfile_pinning_and_duplicate_passfiles(prepared, monkeypatch):
    settings, values, url = prepared
    for bad in [url.replace("25432","15432"), url.replace("medinexus_db002_owner","medinexus_db002_admin"),
                url+"?options=bad", url.replace("@",":synthetic@")]:
        with pytest.raises(fresh.IntegrationSafetyError): fresh.require_settings("schema",values,bad)
    with pytest.raises(fresh.IntegrationSafetyError):
        fresh.require_settings("schema",{**values,"HMS_LINUX_TEST_PASSFILE":values["HMS_LINUX_OWNER_PASSFILE"]},url)
    calls=[]
    monkeypatch.setattr(fresh,"create_engine",lambda url,**kw:calls.append((url,kw)))
    fresh.engine_for(settings,settings.profile['admin_role'],read_only=True)
    fresh.engine_for(settings,settings.profile['owner_role'],read_only=False)
    assert calls[0][1]['connect_args']['passfile']==values['HMS_LINUX_ADMIN_PASSFILE']
    assert calls[1][1]['connect_args']['passfile']==values['HMS_LINUX_OWNER_PASSFILE']
    assert 'default_transaction_read_only=on' in calls[0][1]['connect_args']['options']


class IdentityDB:
    def __init__(self,p,role,pid):
        self.p,self.role,self.pid=p,role,pid
        self.row=(p['database'],role,role,p['server_address'],5432,'180007',p['system_id'],datetime(2026,1,1,tzinfo=timezone.utc),pid)
        self.owner=p['owner_role'];self.directory=p['data_directory'];self.other_sessions=0;self.public=0
        self.principals=[(p['admin_role'],True,True,True,True,True,True,True,0),
                         (p['owner_role'],True,False,False,False,False,False,False,0),
                         (p['test_role'],True,False,False,False,False,False,False,0)]
    def __enter__(self):return self
    def __exit__(self,*_a):pass
    def begin(self):return nullcontext()
    def execute(self,statement,*_a,**_k):
        query=str(statement)
        if 'FROM pg_catalog.pg_control_system' in query:return Result(self.row)
        if 'pg_get_userbyid(datdba)' in query:return Result(self.owner)
        if 'FROM pg_roles r' in query:return Result(self.principals)
        if "current_setting('data_directory')" in query:return Result(self.directory)
        if 'current_schema()' in query:return Result('public')
        if 'FROM pg_settings' in query:return Result([(n,'on') for n in ['fsync','full_page_writes','synchronous_commit']])
        if 'SELECT has_database_privilege' in query:return Result(
            (True,)*7 if self.role==self.p['admin_role'] else
            (True,False,False,True,False,False,False) if self.role==self.p['test_role'] else
            (True,True,True,True,True,False,False))
        if 'SELECT (SELECT count(*) FROM pg_database' in query:return Result(self.public)
        if 'SHOW transaction_read_only' in query:return Result('on')
        if 'pg_stat_activity' in query:return Result(self.other_sessions)
        if 'pg_try_advisory' in query:return Result(True)
        if 'SET TRANSACTION' in query:return Result(None)
        pytest.fail('Unexpected SQL in identity mock')


class IdentityEngine:
    def __init__(self,db):self.db=db;self.disposed=False
    def connect(self):return self.db
    def dispose(self):self.disposed=True


def test_valid_paired_proof_and_cross_cluster_rejection(prepared,monkeypatch):
    settings,_values,_url=prepared;p=settings.profile
    owner=IdentityDB(p,p['owner_role'],10);admin=IdentityDB(p,p['admin_role'],20)
    engine=IdentityEngine(admin);monkeypatch.setattr(fresh,'engine_for',lambda *_a,**_k:engine)
    assert fresh.paired_proof(owner,settings,p['owner_role'])[:2]==owner.row[6:8]
    assert engine.disposed
    admin.row=(*admin.row[:7],datetime(2026,1,2,tzinfo=timezone.utc),20)
    with pytest.raises(fresh.IntegrationSafetyError):fresh.paired_proof(owner,settings,p['owner_role'])


@pytest.mark.parametrize('index,value',[(0,'medinexus_cloud'),(1,'postgres'),(2,'postgres'),
    (3,'172.25.0.3'),(4,15432),(5,'180006'),(6,'9'*19),(7,None)])
def test_identity_mismatches_fail_before_mutation(prepared,index,value):
    settings,_,_=prepared;p=settings.profile;db=IdentityDB(p,p['owner_role'],10)
    changed=list(db.row);changed[index]=value;db.row=tuple(changed)
    with pytest.raises(fresh.IntegrationSafetyError):fresh.identity(db,settings,p['owner_role'])


def test_maintenance_owner_privileges_directory_and_sessions(prepared,monkeypatch):
    settings,_,_=prepared;p=settings.profile
    for field,value in [('owner','postgres'),('directory','/wrong'),('principals',[]),('public',1)]:
        admin=IdentityDB(p,p['admin_role'],20);setattr(admin,field,value)
        with pytest.raises(fresh.IntegrationSafetyError):fresh.identity(admin,settings,p['admin_role'])
    actor=IdentityDB(p,p['owner_role'],10);admin=IdentityDB(p,p['admin_role'],20);admin.other_sessions=1
    monkeypatch.setattr(fresh,'engine_for',lambda *_a,**_k:IdentityEngine(admin))
    with pytest.raises(fresh.IntegrationSafetyError,match='sessions'):
        fresh.paired_proof(actor,settings,p['owner_role'],exclusive=True)
    admin.other_sessions=0;admin.row=(*admin.row[:8],10)
    with pytest.raises(fresh.IntegrationSafetyError,match='independent'):
        fresh.paired_proof(actor,settings,p['owner_role'])


def test_helper_catalog_proof_and_only_narrow_empty_exception(monkeypatch):
    fresh.helper_proof(DB002Connection())
    for db in [DB002Connection(schema_owner='other'),DB002Connection(function_acl=[]),
               DB002Connection(schema_acl=[]),DB002Connection(schema_create=True),
               DB002Connection(functions=[])]:
        with pytest.raises(base.UnsafeDatabase):fresh.helper_proof(db)
    monkeypatch.setattr(fresh,'helper_proof',lambda _c:None)
    inventory = Mock()
    monkeypatch.setattr(fresh, 'verify_inventory', inventory)
    settings = SimpleNamespace(profile={'admin_role':'medinexus_db002_admin'})
    fresh.baseline(EmptyDatabaseConnection(schemas=[('db002_identity',)],
        objects=[base.DB002_HELPER_OBJECT]),helper=True,settings=settings)
    assert inventory.call_args.args[2:] == ("helper", "medinexus_db002_admin")
    with pytest.raises(base.UnsafeDatabase):fresh.baseline(EmptyDatabaseConnection(
        schemas=[('db002_identity',)],objects=[base.DB002_HELPER_OBJECT,('public','users','r')]),helper=True,settings=settings)


def test_fixture_identity_remains_test_role_only(prepared,monkeypatch):
    settings,_,url=prepared;p=settings.profile
    db=Database(p);row=list(db.identity);row[1]=p['owner_role'];db.identity=tuple(row)
    monkeypatch.setattr(fixture_target,'verify_container',lambda _p:None)
    with pytest.raises(fresh.IntegrationSafetyError):fixture_target.verify_database(db,base.make_url(url),p['system_id'],p)


def test_source_head_mismatch_stops_without_engine(monkeypatch):
    monkeypatch.setattr(fresh.ScriptDirectory,'from_config',lambda _c:SimpleNamespace(get_heads=lambda:['wrong']))
    with pytest.raises(fresh.IntegrationSafetyError,match='head'):fresh.source_head()


def test_wrong_installed_revision_rejected_before_catalog(prepared,monkeypatch):
    settings,_,_=prepared
    monkeypatch.setattr(fresh,'helper_proof',lambda _c:None)
    db=SimpleNamespace(execute=lambda _s:Result(['wrong']))
    with pytest.raises(fresh.IntegrationSafetyError,match='revision'):fresh.verify_installed(db,settings)


def test_type_aliases_reflect_postgresql_storage():
    dialect=postgresql.dialect()
    assert fresh.type_signature(Float(),dialect)==fresh.type_signature(postgresql.DOUBLE_PRECISION(),dialect)
    assert fresh.type_signature(Float(2),dialect)==fresh.type_signature(REAL(),dialect)
    assert fresh.type_signature(postgresql.ENUM('a',name='test_role',schema='public'),dialect)==fresh.type_signature(postgresql.ENUM('a',name='test_role'),dialect)


def test_independent_verification_uses_fresh_read_only_connections(prepared,monkeypatch):
    settings,_,_=prepared;p=settings.profile;engines=[]
    def factory(_s,role,**kw):
        assert kw['read_only'];engine=IdentityEngine(IdentityDB(p,role,100+len(engines)))
        engines.append(engine);return engine
    monkeypatch.setattr(fresh,'engine_for',factory)
    monkeypatch.setattr(fresh,'baseline',lambda _c,**_k:None)
    result=fresh.verify_state(settings,'empty',p['owner_role'])
    assert result['state']=='empty' and len(engines)==2 and all(e.disposed for e in engines)


@pytest.mark.parametrize('fail_phase',['none','metadata','mrn','review','stamp','precommit','postcommit'])
def test_owner_transaction_atomic_stamp_and_no_retry(prepared,monkeypatch,fail_phase):
    settings,values,url=prepared;engine=create_engine('sqlite:///:memory:',poolclass=StaticPool)
    with engine.begin() as conn:conn.execute(text('CREATE TABLE probe (value INTEGER)'))
    factory_calls=[];stamps=[];proofs=[]
    monkeypatch.setattr(fresh,'require_settings',lambda *_a,**_k:settings)
    monkeypatch.setattr(fresh,'engine_for',lambda *_a,**_k:factory_calls.append(True) or engine)
    monkeypatch.setattr(fresh,'mutation_boundary',lambda *_a,**_k:None)
    monkeypatch.setattr(fresh,'revalidate',lambda *_a:None)
    monkeypatch.setattr(fresh,'paired_proof',lambda *_a,**_k:None)
    monkeypatch.setattr(fresh,'DEFAULT_DDL',())
    monkeypatch.setattr(engine,'dispose',lambda:None)
    def stage(name,conn):
        conn.execute(text('INSERT INTO probe VALUES (1)'))
        if fail_phase==name:raise RuntimeError('synthetic '+name)
    monkeypatch.setattr(base,'current_metadata',lambda:SimpleNamespace(create_all=lambda c:stage('metadata',c)))
    monkeypatch.setattr(base,'install_patient_identity_database_objects',lambda c:stage('mrn',c))
    monkeypatch.setattr(base,'install_medical_review_revision_guards',lambda c:stage('review',c))
    real_configure=fresh.MigrationContext.configure
    def configure(conn):
        context=real_configure(conn)
        real_stamp=context.stamp
        def stamp(scripts,head):
            assert conn.in_transaction();stamps.append(head)
            real_stamp(scripts,head)
            if fail_phase=='stamp':raise RuntimeError('synthetic stamp failure')
        context.stamp=stamp;return context
    monkeypatch.setattr(fresh.MigrationContext,'configure',configure)
    @event.listens_for(engine,'before_cursor_execute',retval=True)
    def replace_pg_revoke(_conn,_cursor,statement,params,_context,_many):
        return ('SELECT 1',()) if statement.startswith('REVOKE ') else (statement,params)
    def precommit(*_a):
        if fail_phase=='precommit':raise RuntimeError('synthetic precommit')
    monkeypatch.setattr(fresh,'verify_installed',precommit)
    def independent(_s,mode,role):
        proofs.append((mode,role))
        if mode=='installed' and fail_phase=='postcommit':raise RuntimeError('synthetic independent failure')
    monkeypatch.setattr(fresh,'verify_state',independent)
    if fail_phase=='none':assert fresh.bootstrap_linux(url,values)==fresh.EXPECTED_HEAD
    else:
        with pytest.raises(fresh.InitializationStopped):fresh.bootstrap_linux(url,values)
    assert len(factory_calls)==1
    with engine.connect() as conn:
        assert conn.execute(text('SELECT count(*) FROM probe')).scalar_one()==(3 if fail_phase in ('none','postcommit') else 0)
        if inspect(conn).has_table('alembic_version'):
            rows=conn.execute(text('SELECT version_num FROM alembic_version')).scalars().all()
            assert rows==([fresh.EXPECTED_HEAD] if fail_phase in ('none','postcommit') else [])
    if fail_phase=='none':assert [role for mode,role in proofs if mode=='installed']==[settings.profile[k+'_role'] for k in ('admin','owner','test')]


def test_unauthorized_helper_install_and_cli_error_redaction(prepared,monkeypatch,capsys):
    _,values,_=prepared
    with pytest.raises(fresh.IntegrationSafetyError):fresh.install_helper(values)
    monkeypatch.setattr(fresh,'install_helper',lambda:(_ for _ in ()).throw(RuntimeError('synthetic-sentinel-secret')))
    assert fresh.main(['helper','--authorize','helper'])==1
    assert 'synthetic-sentinel-secret' not in capsys.readouterr().err
    with pytest.raises(SystemExit):fresh.main(['helper','--authorize','helper','--retry','synthetic-sentinel-secret'])
    assert 'synthetic-sentinel-secret' not in capsys.readouterr().err


def test_windows_dispatch_and_new_linux_dispatch_are_separate(prepared,monkeypatch):
    _,_,url=prepared
    monkeypatch.setenv('HMS_DISPOSABLE_LAB_PROFILE','linux_docker')
    monkeypatch.setattr(fresh,'bootstrap_linux',lambda received:('LINUX',received))
    assert base.bootstrap(url)==('LINUX',url)
    monkeypatch.setenv('HMS_DISPOSABLE_LAB_PROFILE','windows_db002')
    with pytest.raises(base.UnsafeDatabase):base._db002_exact_url(url,base.DB002_OWNER)


def test_windows_verifier_keeps_original_mode_role_allowlist(monkeypatch):
    from scripts import db003_verify
    monkeypatch.setattr(db003_verify,'load_profile',lambda:None)
    monkeypatch.setattr(db003_verify,'create_engine',lambda *_a,**_k:pytest.fail('connected'))
    for mode,role in [('empty','medinexus_db002_admin'),('installed','medinexus_db002_owner')]:
        with pytest.raises(ValueError):db003_verify.verify(mode,role)


@pytest.mark.parametrize('outcome',['success','ddl_failure','proof_failure','commit_uncertain','postcommit_failure'])
def test_helper_transaction_separate_commit_and_no_automatic_retry(prepared,monkeypatch,outcome):
    from test_qa010b_browser_fixture import FakeEngine,FakeTransaction
    settings,_,_=prepared;engine=FakeEngine();statements=[];verifications=[]
    monkeypatch.setattr(fresh,'require_settings',lambda *_a,**_k:settings)
    monkeypatch.setattr(fresh,'engine_for',lambda *_a,**_k:engine)
    monkeypatch.setattr(fresh,'mutation_boundary',lambda *_a,**_k:None)
    monkeypatch.setattr(fresh,'revalidate',lambda *_a:None)
    monkeypatch.setattr(fresh,'paired_proof',lambda *_a,**_k:None)
    def execute(statement):
        statements.append(str(statement))
        if outcome=='ddl_failure' and 'CREATE FUNCTION' in str(statement):raise RuntimeError('synthetic DDL failure')
    engine.connection.execute=execute
    def proof(_c):
        if outcome=='proof_failure':raise fresh.IntegrationSafetyError('synthetic helper mismatch')
    monkeypatch.setattr(fresh,'helper_proof',proof)
    def verify(_s,mode,role):
        verifications.append((mode,role))
        if mode=='helper' and outcome=='postcommit_failure':raise RuntimeError('synthetic independent failure')
    monkeypatch.setattr(fresh,'verify_state',verify)
    if outcome=='commit_uncertain':
        class Uncertain(FakeTransaction):
            def __exit__(self,*args):
                super().__exit__(*args)
                raise RuntimeError('synthetic lost COMMIT acknowledgment')
        engine.connection.transaction=Uncertain()
    if outcome=='success':assert fresh.install_helper()['independently_verified'] is True
    else:
        with pytest.raises(fresh.InitializationStopped):fresh.install_helper()
    assert statements.count(fresh.HELPER_DDL[0])==1
    assert all('IF NOT EXISTS' not in s and 'OR REPLACE' not in s for s in statements)
    assert engine.disposed
    if outcome in ('ddl_failure','proof_failure'):assert engine.connection.transaction.rolled_back
    if outcome=='success':assert verifications==[('empty',settings.profile['admin_role']),('helper',settings.profile['admin_role']),('helper',settings.profile['test_role'])]


def test_unexpected_existing_helper_stops_before_write_engine(prepared,monkeypatch):
    settings,_,_=prepared
    monkeypatch.setattr(fresh,'require_settings',lambda *_a,**_k:settings)
    def nonempty(*_a):raise fresh.IntegrationSafetyError('existing objects')
    monkeypatch.setattr(fresh,'verify_state',nonempty)
    monkeypatch.setattr(fresh,'engine_for',lambda *_a,**_k:pytest.fail('write connection'))
    with pytest.raises(fresh.IntegrationSafetyError):fresh.install_helper()


@pytest.mark.parametrize('change',['no_ignore','forwarded','api_failure'])
def test_codespaces_forwarding_gate_is_read_only_and_fails_closed(tmp_path,monkeypatch,change):
    file=tmp_path/'.vscode-remote/data/Machine/settings.json';file.parent.mkdir(parents=True)
    file.write_text(json.dumps({'remote.portsAttributes':{'25432':{'onAutoForward':'notify' if change=='no_ignore' else 'ignore'}}}))
    monkeypatch.setattr(Path,'home',lambda:tmp_path)
    monkeypatch.setenv('CODESPACES','true');monkeypatch.setenv('CODESPACE_NAME','synthetic-unit')
    def run(args,**_kw):
        assert args[:3]==['gh','codespace','ports'] and 'forward' not in args and 'visibility' not in args
        return SimpleNamespace(returncode=1 if change=='api_failure' else 0,
                               stdout=json.dumps([{'sourcePort':25432}] if change=='forwarded' else []))
    monkeypatch.setattr(fresh.subprocess,'run',run)
    with pytest.raises(fresh.IntegrationSafetyError):fresh.verify_forwarding(25432)


class ModelInspector:
    def get_columns(self,*_a,**_k):return [{'name':'id','type':Integer(),'nullable':False}]
    def get_pk_constraint(self,*_a,**_k):return {'constrained_columns':['id']}
    def get_unique_constraints(self,*_a,**_k):return []
    def get_check_constraints(self,*_a,**_k):return []
    def get_foreign_keys(self,*_a,**_k):return []
    def get_indexes(self,*_a,**_k):return []


class InstalledDB:
    dialect=postgresql.dialect()
    def __init__(self,owner):self.owner=owner;self.rows=0;self.marker=(True,False,False,False)
    def execute(self,statement):
        query=str(statement)
        if 'SELECT version_num' in query:return Result([fresh.EXPECTED_HEAD])
        if 'SELECT count(*) FROM public.' in query:return Result(self.rows)
        if 'SELECT DISTINCT pg_get_userbyid' in query:return Result([self.owner])
        if 'aclexplode' in query:return Result(0)
        if 'has_table_privilege' in query:return Result(self.marker)
        pytest.fail('Unexpected schema mock query')


@pytest.mark.parametrize('change',['none','type','nullability','pk','unique','checks','foreign','index','rows','owner','marker'])
def test_independent_model_and_migration_state_validation(prepared,monkeypatch,change):
    settings,_,_=prepared;model=MetaData();Table('users',model,Column('id',Integer,primary_key=True))
    monkeypatch.setattr(base,'current_metadata',lambda:model)
    for name in ['helper_proof','verify_schema_layout','verify_required_objects','verify_operation_objects','verify_guards_and_acl','verify_catalog']:
        monkeypatch.setattr(fresh,name,lambda *_a:None)
    inspector=ModelInspector();monkeypatch.setattr(fresh,'inspect',lambda _c:inspector)
    db=InstalledDB(settings.profile['owner_role'])
    if change=='type':inspector.get_columns=lambda *_a,**_k:[{'name':'id','type':String(),'nullable':False}]
    if change=='nullability':inspector.get_columns=lambda *_a,**_k:[{'name':'id','type':Integer(),'nullable':True}]
    if change=='pk':inspector.get_pk_constraint=lambda *_a,**_k:{'constrained_columns':[]}
    if change=='unique':inspector.get_unique_constraints=lambda *_a,**_k:[{'column_names':['id']}]
    if change=='checks':inspector.get_check_constraints=lambda *_a,**_k:[{'name':'unexpected'}]
    if change=='foreign':inspector.get_foreign_keys=lambda *_a,**_k:[{'constrained_columns':['id'],'referred_table':'other','referred_columns':['id'],'referred_schema':'outside'}]
    if change=='index':inspector.get_indexes=lambda *_a,**_k:[{'name':'extra','unique':False}]
    if change=='rows':db.rows=1
    if change=='owner':db.owner='wrong'
    if change=='marker':db.marker=(True,True,False,False)
    if change=='none':assert fresh.verify_installed(db,settings)['application_rows']==0
    else:
        with pytest.raises(fresh.IntegrationSafetyError):fresh.verify_installed(db,settings)


def test_linux_cli_paths_do_not_echo_exceptions_or_unknown_values(monkeypatch,capsys):
    from scripts import db003_verify
    monkeypatch.setenv('HMS_DISPOSABLE_LAB_PROFILE','linux_docker')
    monkeypatch.setattr(db003_verify,'verify',lambda *_a:(_ for _ in ()).throw(RuntimeError('synthetic-sentinel-secret')))
    assert db003_verify.main(['installed','medinexus_db002_owner'])==1
    assert 'synthetic-sentinel-secret' not in capsys.readouterr().err
    monkeypatch.setattr('sys.argv',['bootstrap_fresh_db.py','--bad','synthetic-sentinel-secret'])
    with pytest.raises(SystemExit):base.main()
    assert 'synthetic-sentinel-secret' not in capsys.readouterr().err


def test_process_application_url_cannot_be_hidden_by_environment_map(prepared,monkeypatch):
    settings,values,url=prepared
    monkeypatch.setenv('HMS_DATABASE_URL','synthetic-application-target')
    with pytest.raises(fresh.IntegrationSafetyError):fresh.require_settings('schema',values,url)
    with pytest.raises(fresh.IntegrationSafetyError):fresh.revalidate(settings)


def test_approval_context_does_not_retain_or_render_transport_secrets(prepared):
    _,values,url=prepared
    settings=fresh.require_settings('schema',{**values,'GITHUB_TOKEN':'synthetic-sentinel-secret'},url)
    assert 'GITHUB_TOKEN' not in settings.environ
    assert 'synthetic-sentinel-secret' not in repr(settings)


class GuardCatalog:
    def __init__(self,settings):
        owner,test=settings.profile['owner_role'],settings.profile['test_role']
        self.functions=[]
        for name,ddl in [('assign_and_protect_patient_mrn',fresh.MRN_FUNCTION_DDL),
                         ('validate_medical_review_revision_insert',fresh.VALIDATE_INSERT_FUNCTION_SQL),
                         ('reject_medical_review_revision_change',fresh.IMMUTABLE_FUNCTION_SQL)]:
            body=fresh.re.search(r'AS\s+\$\$(.*?)\$\$',ddl,fresh.re.S|fresh.re.I).group(1)
            self.functions.append((name,body,owner,0,'trigger',False,None,'plpgsql'))
        self.triggers=[('users_patient_mrn_guard','users','assign_and_protect_patient_mrn',23,'O',0,True,['mrn','role']),
                       ('medical_review_revision_validate_insert','medical_review_revisions','validate_medical_review_revision_insert',7,'O',0,True,[]),
                       ('medical_review_revision_immutable_rows','medical_review_revisions','reject_medical_review_revision_change',27,'O',0,True,[]),
                       ('medical_review_revision_immutable_truncate','medical_review_revisions','reject_medical_review_revision_change',34,'O',0,True,[])]
        self.relations=[(name,kind,owner) for name,kind in [('users','r'),('alembic_version','r'),('users_id_seq','S'),('patient_mrn_seq','S')]]
        self.acl=[]
        for name,kind,_ in self.relations:
            for privilege in (['SELECT'] if name=='alembic_version' else ['USAGE','SELECT'] if kind=='S' else ['SELECT','INSERT','UPDATE','DELETE']):
                self.acl.append((name,test,privilege,False,owner))
        self.defaults=[('r','public',test,p,False,owner) for p in ['SELECT','INSERT','UPDATE','DELETE']]
        self.defaults += [('S','public',test,p,False,owner) for p in ['USAGE','SELECT']]
        self.defaults += [('f','',owner,'EXECUTE',False,owner)]
        self.public_execution=0
        self.schemas=['db002_identity'];self.types=[]
    def execute(self,statement):
        query=str(statement)
        if query.startswith('SELECT nspname FROM pg_namespace'):return Result(self.schemas)
        if query.startswith('SELECT t.typname,t.typtype'):return Result(self.types)
        if query.startswith('SELECT p.proname,p.prosrc'):return Result(self.functions)
        if query.startswith('SELECT t.tgname'):return Result(self.triggers)
        if query.startswith('SELECT c.relname,c.relkind'):return Result(self.relations)
        if query.startswith('SELECT c.relname,pg_get_userbyid'):return Result(self.acl)
        if 'FROM pg_default_acl' in query:return Result(self.defaults)
        if query.startswith('SELECT count(*) FROM pg_proc'):return Result(self.public_execution)
        pytest.fail('Unexpected guard ACL query')


@pytest.mark.parametrize('change',['none','function','trigger','relation','acl_principal','sequence_update','marker_write','default_acl','public_execution','schema','type'])
def test_exact_clinical_guards_and_owner_test_acls(prepared,change):
    settings,_,_=prepared;metadata=MetaData();Table('users',metadata,Column('id',Integer,primary_key=True))
    db=GuardCatalog(settings)
    if change=='function':db.functions[0]=(db.functions[0][0],'unsafe body',*db.functions[0][2:])
    if change=='trigger':db.triggers[0]=(*db.triggers[0][:3],17,*db.triggers[0][4:])
    if change=='relation':db.relations.append(('unexpected','r',settings.profile['owner_role']))
    if change=='acl_principal':db.acl.append(('users','unapproved','SELECT',False,settings.profile['owner_role']))
    if change=='sequence_update':db.acl.append(('users_id_seq',settings.profile['test_role'],'UPDATE',False,settings.profile['owner_role']))
    if change=='marker_write':db.acl.append(('alembic_version',settings.profile['test_role'],'INSERT',False,settings.profile['owner_role']))
    if change=='default_acl':db.defaults.append(('f','','PUBLIC','EXECUTE',False,settings.profile['owner_role']))
    if change=='public_execution':db.public_execution=1
    if change=='schema':db.schemas.append('unapproved')
    if change=='type':db.types.append(('unapproved','e'))
    if change=='none':fresh.verify_guards_and_acl(db,settings,metadata)
    else:
        with pytest.raises(fresh.IntegrationSafetyError):fresh.verify_guards_and_acl(db,settings,metadata)


@pytest.mark.parametrize('labels',[('A','B'),('A','C')])
def test_reflected_enum_labels_must_equal_current_metadata(prepared,monkeypatch,labels):
    settings,_,_=prepared;model=MetaData()
    Table('users',model,Column('id',Integer,primary_key=True),Column('status',postgresql.ENUM('A','B',name='source_status'),nullable=False))
    monkeypatch.setattr(base,'current_metadata',lambda:model)
    for name in ['helper_proof','verify_schema_layout','verify_required_objects','verify_operation_objects','verify_guards_and_acl','verify_catalog']:
        monkeypatch.setattr(fresh,name,lambda *_a:None)
    inspector=ModelInspector()
    inspector.get_columns=lambda *_a,**_k:[{'name':'id','type':Integer(),'nullable':False},
        {'name':'status','type':postgresql.ENUM(*labels,name='source_status',schema='public'),'nullable':False}]
    monkeypatch.setattr(fresh,'inspect',lambda _c:inspector)
    if labels==('A','B'):fresh.verify_installed(InstalledDB(settings.profile['owner_role']),settings)
    else:
        with pytest.raises(fresh.IntegrationSafetyError,match='enum'):fresh.verify_installed(InstalledDB(settings.profile['owner_role']),settings)


def test_installed_proof_cannot_omit_catalog_verification(prepared,monkeypatch):
    settings,_,_=prepared;model=MetaData();Table('users',model,Column('id',Integer,primary_key=True))
    monkeypatch.setattr(base,'current_metadata',lambda:model)
    for name in ['helper_proof','verify_schema_layout','verify_required_objects','verify_operation_objects','verify_guards_and_acl']:
        monkeypatch.setattr(fresh,name,lambda *_a:None)
    monkeypatch.setattr(fresh,'inspect',lambda _c:ModelInspector())
    catalog=Mock(side_effect=fresh.IntegrationSafetyError('synthetic catalog drift'))
    monkeypatch.setattr(fresh,'verify_catalog',catalog)
    with pytest.raises(fresh.IntegrationSafetyError,match='catalog drift'):
        fresh.verify_installed(InstalledDB(settings.profile['owner_role']),settings)
    assert catalog.call_count==1 and catalog.call_args.args[2]==settings.profile['admin_role']
