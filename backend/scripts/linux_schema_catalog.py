"""Read-only PostgreSQL 18 schema proof. No engine or environment on import.

Expression comparison is deliberately bounded, not a general SQL equivalence
solver. Unsupported syntax/casts fail closed; never remove arbitrary tokens.
"""
import re
from collections import Counter
from sqlalchemy import text, CheckConstraint, PrimaryKeyConstraint, UniqueConstraint, ForeignKeyConstraint
from sqlalchemy.dialects import postgresql
from integration_harness import IntegrationSafetyError


def stop():
    raise IntegrationSafetyError('Linux catalog definition is unsupported or differs')


_TOKEN = re.compile(r"\s+|'(?:''|[^'])*'|\"(?:\"\"|[^\"])*\"|(?:[0-9]+(?:\.[0-9]+)?)|[A-Za-z_][A-Za-z_0-9$]*|::|>=|<=|<>|!=|[(),.\[\]=<>~+*/-]")

# Current source CHECK maximum: 427 characters / 85 tokens. Catalog casts and
# grouping need headroom, but never unbounded recursion or token allocation.
MAX_EXPRESSION_LENGTH = 16384
MAX_EXPRESSION_TOKENS = 4096
MAX_EXPRESSION_DEPTH = 64


class EnumType(str):
    def __new__(cls, name, labels, schema='public'):
        if schema != 'public' or not labels or len(set(labels)) != len(labels):stop()
        obj = super().__new__(cls, 'enum:' + name)
        obj.name, obj.labels, obj.schema = name, tuple(labels), schema
        return obj


class Expression:
    def __init__(self, source, columns=None):
        if not isinstance(source, str) or not source.strip() or len(source)>MAX_EXPRESSION_LENGTH:stop()
        self.columns = columns or {}
        self.enums = {t.name:t for t in self.columns.values() if isinstance(t,EnumType)}
        self.tokens = []
        self.depth = 0
        offset = 0
        while offset < len(source):
            match = _TOKEN.match(source, offset)
            if not match:
                stop()
            token = match.group(); offset = match.end()
            if token.isspace():
                continue
            if token.startswith("'"):
                self.tokens.append(('string', token[1:-1].replace("''", "'")))
            elif token.startswith('"'):
                self.tokens.append(('identifier', token[1:-1].replace('""', '"')))
            elif token[0].isdigit():
                self.tokens.append(('number', token))
            else:
                self.tokens.append(token.lower())
            if len(self.tokens)>MAX_EXPRESSION_TOKENS:stop()
        self.pos = 0

    def peek(self):
        return self.tokens[self.pos] if self.pos < len(self.tokens) else None

    def take(self, expected=None):
        value = self.peek()
        if value is None or (expected is not None and value != expected):
            stop()
        self.pos += 1
        return value

    def word(self):
        token = self.take()
        if isinstance(token, tuple) and token[0] == 'identifier':
            return token[1]
        if isinstance(token, str) and re.fullmatch(r'[a-z_][a-z_0-9$]*', token):
            return token
        stop()

    def parse(self):
        value = self.expr()
        if self.peek() is not None:
            stop()
        pending=[(value,1)]
        while pending:
            node,depth=pending.pop()
            if depth>MAX_EXPRESSION_DEPTH:stop()
            pending.extend((x,depth+1) for x in node[1:] if isinstance(x,tuple))
        return value

    def expr(self, minimum=0):
        self.depth += 1
        if self.depth>MAX_EXPRESSION_DEPTH:stop()
        try:
            return self._expr(minimum)
        finally:
            self.depth -= 1

    def _expr(self, minimum=0):
        token = self.peek()
        if token == 'not':
            self.take(); left = ('not', self.expr(25))
        elif token == '(':
            self.take(); left = self.expr(); self.take(')')
        elif isinstance(token, tuple) and token[0] in ('string', 'number'):
            left = self.take()
        elif token in ('null', 'true', 'false'):
            left = (self.take(),)
        else:
            name = self.word()
            if name == 'array' and self.peek() == '[':
                self.take(); args = self.arguments(']'); left = ('array', *args)
            elif self.peek() == '(':
                self.take()
                if name == 'extract':
                    part = self.word(); self.take('from'); arg = self.expr(); self.take(')')
                    if part not in ('hour', 'minute', 'second'):stop()
                    left = ('call', 'extract', ('field', part), arg)
                else:
                    if name not in {'length','btrim','num_nonnulls','to_char','lower','regexp_replace','any','all'}:stop()
                    left = ('call', name, *self.arguments(')'))
            else:
                if name not in self.columns:stop()
                left = ('column', name)
        while self.peek() == '::':
            self.take(); target = self.word()
            if self.peek()=='.':
                self.take()
                if target!='public':stop()
                target=self.word()
                if target not in self.enums:stop()
            if target == 'character':
                self.take('varying'); target = 'varchar'
            array = False
            if self.peek() == '[':
                self.take(); self.take(']'); array = True
            # Only identities and the reviewed lossless varchar/text coercions.
            if target in self.enums:
                enum=self.enums[target]
                def literal(node):
                    if node[0]=='enum_literal' and node[1]==target:return node
                    if node[0]!='string' or node[1] not in enum.labels:stop()
                    return ('enum_literal',target,node[1])
                if array and left[0]=='array':left=('array',*(literal(x) for x in left[1:]))
                elif not array and left[0]=='column' and self.columns[left[1]]==enum:pass
                elif not array:left=literal(left)
                else:stop()
            elif array and left[0] == 'array' and target == 'text' and all(x[0] == 'string' for x in left[1:]):
                pass
            elif not array and left[0] == 'string' and target in ('text','varchar'):
                pass
            elif not array and left[0] == 'column' and target == 'text' and self.columns[left[1]] in ('text','varchar'):
                pass
            elif not array and left[0] == 'call' and left[1] in ('btrim','lower','regexp_replace','to_char') and target == 'text':
                pass
            elif not array and left[0] in ('number','string') and target in ('numeric','integer') and re.fullmatch(r'0|[1-9][0-9]{0,8}',left[1]):
                left = ('number',left[1])
            else:
                stop()
        precedence = {'or':10,'and':20,'=':30,'<>':30,'!=':30,'<':30,'>':30,'<=':30,'>=':30,'~':30,'is':30,'in':30,'not':30,'between':30}
        while self.peek() in precedence and precedence[self.peek()] >= minimum:
            op = self.take(); level = precedence[op]
            if op == 'is':
                negate = self.peek() == 'not'
                if negate:self.take()
                self.take('null'); left = ('is_not_null' if negate else 'is_null', left)
            elif op in ('in','not'):
                negate = op == 'not'
                if negate:self.take('in')
                self.take('('); args = self.arguments(')')
                left = ('not_in' if negate else 'in', left, *args)
            elif op == 'between':
                low = self.expr(31); self.take('and'); high = self.expr(31)
                left = self.boolean('and', ('>=',left,low), ('<=',left,high))
            else:
                right = self.expr(level+1)
                if op in ('and','or'):
                    left = self.boolean(op,left,right)
                elif op == '=' and right[:2] == ('call','any') and len(right)==3 and right[2][0]=='array':
                    left = ('in',left,*right[2][1:])
                elif op in ('<>','!=') and right[:2] == ('call','all') and len(right)==3 and right[2][0]=='array':
                    left = ('not_in',left,*right[2][1:])
                else:
                    left = ('<>' if op=='!=' else op,left,right)
        return left

    def arguments(self, end):
        result = []
        if self.peek() == end:stop()
        while True:
            result.append(self.expr())
            if self.peek() != ',':break
            self.take()
        self.take(end)
        return result

    @staticmethod
    def boolean(op,left,right):
        return (op, *(left[1:] if left[0]==op else (left,)), *(right[1:] if right[0]==op else (right,)))


def expression(source, columns):
    if not isinstance(source,str) or not source.strip():stop()
    return normalize_enums(Expression(source,columns).parse(),columns)


def normalize_enums(node, columns):
    """Resolve only literal comparisons against independently known enum columns."""
    if node[0] in ('in','not_in','=','<>','<','>','<=','>=') and node[1][0]=='column':
        enum=columns.get(node[1][1])
        if isinstance(enum,EnumType):
            args=[]
            for arg in node[2:]:
                if arg[0]=='enum_literal':
                    if arg[1]!=enum.name:stop()
                    arg=('string',arg[2])
                if arg[0]!='string' or arg[1] not in enum.labels:stop()
                args.append(arg)
            return (node[0],node[1],*args)
    if node[0]=='enum_literal':stop()
    return tuple(normalize_enums(x,columns) if isinstance(x,tuple) else x for x in node)


def references(node):
    if node[0]=='column':return {node[1]}
    return set().union(*(references(x) for x in node[1:] if isinstance(x,tuple)))


def column_types(table):
    result={}
    for col in table.columns:
        if getattr(col.type,'collation',None) is not None:stop()
        value=str(col.type.compile(dialect=postgresql.dialect())).lower()
        result[col.name]=(EnumType(col.type.name,col.type.enums,col.type.schema or 'public') if getattr(col.type,'enums',None) is not None and getattr(col.type,'native_enum',False) else 'varchar' if value.startswith('varchar') else 'text' if value=='text' else value)
    return result


def compiled(value):
    return str(value.compile(dialect=postgresql.dialect(),compile_kwargs={'literal_binds':True,'include_table':False}))


CONSTRAINTS = text("""
SELECT n.nspname AS schema, r.relname AS relation, c.conname AS name, c.contype AS kind,
 ARRAY(SELECT a.attname FROM unnest(c.conkey) WITH ORDINALITY k(num,ord)
       JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.num ORDER BY k.ord) AS columns,
 fn.nspname AS foreign_schema, fr.relname AS foreign_relation,
 ARRAY(SELECT a.attname FROM unnest(c.confkey) WITH ORDINALITY k(num,ord)
       JOIN pg_attribute a ON a.attrelid=c.confrelid AND a.attnum=k.num ORDER BY k.ord) AS foreign_columns,
 c.confupdtype AS update, c.confdeltype AS delete, c.confmatchtype AS match,
 c.condeferrable AS deferrable, c.condeferred AS deferred, c.convalidated AS validated,
 c.conenforced AS enforced, c.connoinherit AS noinherit, c.conislocal AS local,
 c.coninhcount AS inherited, pg_get_expr(c.conbin,c.conrelid,false) AS expression,
 i.relname AS backing_index
FROM pg_constraint c JOIN pg_class r ON r.oid=c.conrelid
JOIN pg_namespace n ON n.oid=r.relnamespace
LEFT JOIN pg_class fr ON fr.oid=c.confrelid LEFT JOIN pg_namespace fn ON fn.oid=fr.relnamespace
LEFT JOIN pg_class i ON i.oid=c.conindid
WHERE (n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') OR c.oid>=16384) AND c.contype<>'n'
""")
INDEXES = text("""
SELECT n.nspname AS schema, r.relname AS relation, ic.relname AS name, am.amname AS method,
 i.indisunique AS unique, i.indisprimary AS primary, i.indisexclusion AS exclusion,
 i.indisvalid AS valid, i.indisready AS ready, i.indislive AS live,
 i.indimmediate AS immediate, i.indnullsnotdistinct AS nulls_not_distinct,
 i.indnkeyatts AS key_count, i.indnatts AS total_count,
 ARRAY(SELECT pg_get_indexdef(i.indexrelid,k,false) FROM generate_series(1,i.indnatts) k) AS keys,
 i.indoption::int2[] AS options,
 ARRAY(SELECT onsp.nspname||'.'||o.opcname||':'||o.opcdefault::text
       FROM unnest(i.indclass) WITH ORDINALITY k(oid,ord)
       JOIN pg_opclass o ON o.oid=k.oid JOIN pg_namespace onsp ON onsp.oid=o.opcnamespace ORDER BY k.ord) AS opclasses,
 ARRAY(SELECT CASE WHEN k.oid=0 THEN '' ELSE cn.nspname||'.'||co.collname END
       FROM unnest(i.indcollation) WITH ORDINALITY k(oid,ord)
       LEFT JOIN pg_collation co ON co.oid=k.oid LEFT JOIN pg_namespace cn ON cn.oid=co.collnamespace ORDER BY k.ord) AS collations,
 pg_get_expr(i.indpred,i.indrelid,false) AS predicate, ic.reloptions AS storage,
 ic.reltablespace AS tablespace, i.indcheckxmin AS checkxmin,
 ic.relkind AS index_kind
FROM pg_index i JOIN pg_class ic ON ic.oid=i.indexrelid
JOIN pg_class r ON r.oid=i.indrelid JOIN pg_namespace n ON n.oid=r.relnamespace
JOIN pg_am am ON am.oid=ic.relam
WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast')
 OR (n.nspname<>'pg_toast' AND ic.oid>=16384)
""")


def constraints_expected(metadata):
    result=[]
    actions={'NO ACTION':'a','RESTRICT':'r','CASCADE':'c','SET NULL':'n','SET DEFAULT':'d',None:'a'}
    for table in metadata.tables.values():
        types=column_types(table)
        for c in table.constraints:
            if c.initially not in (None,'IMMEDIATE','DEFERRED'):stop()
            if any(value not in (None,False,(),[]) for value in dict(c.dialect_options['postgresql']).values()):stop()
            common={'schema':'public','relation':table.name,'name':c.name,'deferrable':bool(c.deferrable),
                    'deferred':c.initially=='DEFERRED','validated':True,'enforced':True,'local':True,'inherited':0}
            if isinstance(c,CheckConstraint):
                common.update(kind='c',noinherit=False,expression=expression(str(c.sqltext),types))
            elif isinstance(c,(PrimaryKeyConstraint,UniqueConstraint)):
                if not len(c.columns):continue
                common.update(kind='p' if isinstance(c,PrimaryKeyConstraint) else 'u',columns=tuple(x.name for x in c.columns))
            elif isinstance(c,ForeignKeyConstraint):
                common.update(kind='f',columns=tuple(e.parent.name for e in c.elements),foreign_schema=c.referred_table.schema or 'public',foreign_relation=c.referred_table.name,
                              foreign_columns=tuple(e.column.name for e in c.elements),update=actions[c.onupdate],delete=actions[c.ondelete],match={'FULL':'f',None:'s','SIMPLE':'s'}[c.match])
            else:stop()
            result.append(common)
    # Alembic creates this table in the same owner transaction.
    result.append(dict(schema='public',relation='alembic_version',name='alembic_version_pkc',kind='p',columns=('version_num',),deferrable=False,deferred=False,validated=True,enforced=True,local=True,inherited=0))
    return result


def verify_constraints(rows, metadata):
    expected=constraints_expected(metadata);remaining=list(expected);backing=[]
    for row in rows:
        matches=[]
        for item in remaining:
            if any(row.get(k)!=v for k,v in item.items() if k not in {'name','columns','foreign_columns','expression'}):continue
            if item['name'] is not None and row.get('name')!=item['name']:continue
            if any(tuple(row.get(k) or ())!=item[k] for k in ('columns','foreign_columns') if k in item):continue
            if 'expression' in item:
                if expression(row.get('expression'),column_types(metadata.tables[item['relation']]))!=item['expression']:continue
                if set(row.get('columns') or ())!=references(item['expression']):continue
            matches.append(item)
        if len(matches)!=1:stop()
        item=matches[0];remaining.remove(item)
        if item['kind'] in ('p','u'):
            if not row.get('backing_index'):stop()
            backing.append((row['backing_index'],item))
        elif row.get('backing_index') and item['kind']!='f':stop()
    if remaining:stop()
    return backing


def opclass(type_name):
    mapping={'integer':'int4_ops','smallint':'int2_ops','bigint':'int8_ops','boolean':'bool_ops','date':'date_ops','timestamp without time zone':'timestamp_ops','timestamp with time zone':'timestamptz_ops','float':'float8_ops','double precision':'float8_ops','real':'float4_ops','text':'text_ops','varchar':'text_ops','bytea':'bytea_ops','uuid':'uuid_ops'}
    if type_name.startswith('enum:'):return 'enum_ops'
    if type_name.startswith('numeric'):return 'numeric_ops'
    if type_name in mapping:return mapping[type_name]
    stop()


def index_expected(metadata,backing):
    result=[]
    for table in metadata.tables.values():
        types=column_types(table)
        for index in table.indexes:
            opts=dict(index.dialect_options['postgresql'])
            if opts.get('ops') or opts.get('include') or opts.get('with') or opts.get('tablespace') or opts.get('using') not in (None,False,'btree') or opts.get('nulls_not_distinct'):stop()
            keys=tuple(expression(compiled(e),types) for e in index.expressions)
            result.append((index.name,table.name,keys,bool(index.unique),False,True,expression(compiled(opts['where']),types) if opts['where'] is not None else None,types))
    for name,c in backing:
        types=column_types(metadata.tables[c['relation']]) if c['relation']!='alembic_version' else {'version_num':'varchar'}
        result.append((name,c['relation'],tuple(('column',x) for x in c['columns']),True,c['kind']=='p',not c['deferrable'],None,types))
    return result


def verify_indexes(rows,metadata,backing):
    expected=index_expected(metadata,backing)
    if len(rows)!=len(expected) or len({r['name'] for r in rows})!=len(rows):stop()
    byname={r['name']:r for r in rows}
    for name,relation,keys,unique,primary,immediate,predicate,types in expected:
        row=byname.get(name)
        if row is None:stop()
        required=dict(schema='public',relation=relation,method='btree',unique=unique,primary=primary,exclusion=False,valid=True,ready=True,live=True,immediate=immediate,nulls_not_distinct=False,key_count=len(keys),total_count=len(keys),tablespace=0,checkxmin=False,index_kind='i')
        if any(row.get(k)!=v for k,v in required.items()) or row.get('storage') not in (None,[]):stop()
        if tuple(expression(k,types) for k in row['keys'])!=keys or tuple(row['options'])!=(0,)*len(keys):stop()
        actual_pred=expression(row['predicate'],types) if row['predicate'] is not None else None
        if actual_pred!=predicate:stop()
        classes=[];collations=[]
        for key in keys:
            type_name=types[key[1]] if key[0]=='column' else 'text' if key[:2] in [('call','lower'),('call','regexp_replace'),('call','btrim')] else None
            if type_name is None:stop()
            classes.append('pg_catalog.'+opclass(type_name)+':true')
            collations.append('pg_catalog.default' if type_name in ('text','varchar') else '')
        if list(row['opclasses'])!=classes or list(row['collations'])!=collations:stop()
    return {('public',name,'i') for name,*_ in expected}

# pg_catalog/information_schema objects allocated by initdb are excluded by
# exact namespace AND bootstrap OID boundary, not an arbitrary name prefix.
# Newly created objects in those namespaces remain visible. The few plpgsql
# extension dependencies are separately allowlisted, never generically trusted.
INVENTORY = text("""
WITH permitted_relations AS (
 SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relname=ANY(:tables)
), automatic_toast AS (
 SELECT c.reltoastrelid AS oid FROM pg_class c WHERE c.oid IN (SELECT oid FROM permitted_relations)
 UNION SELECT i.indexrelid FROM pg_index i WHERE i.indrelid IN
 (SELECT c.reltoastrelid FROM pg_class c WHERE c.oid IN (SELECT oid FROM permitted_relations))
), items AS (
 SELECT n.nspname AS schema,c.relname AS name,c.relkind::text AS kind,c.oid,n.nspname AS ns
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE c.oid NOT IN (SELECT oid FROM automatic_toast)
 UNION ALL
 SELECT n.nspname,p.proname,'routine',p.oid,n.nspname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 UNION ALL
 SELECT n.nspname,t.typname,'type',t.oid,n.nspname FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace
 WHERE NOT (t.typtype='c' AND t.typrelid IN (SELECT oid FROM permitted_relations))
 AND NOT EXISTS (SELECT 1 FROM pg_type b WHERE t.oid=b.typarray AND
   ((b.typtype='c' AND b.typrelid IN (SELECT oid FROM permitted_relations)) OR
    (b.typtype='e' AND b.typname=ANY(:enums) AND b.typnamespace='public'::regnamespace)))
 UNION ALL
 SELECT n.nspname,t.tgname,'trigger',t.oid,n.nspname FROM pg_trigger t
 JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE NOT (t.tgisinternal AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.oid=t.tgconstraint
   AND k.conrelid IN (SELECT oid FROM permitted_relations) AND k.contype IN ('p','u','f')))
 UNION ALL
 SELECT n.nspname,r.rulename,'rule',r.oid,n.nspname FROM pg_rewrite r
 JOIN pg_class c ON c.oid=r.ev_class JOIN pg_namespace n ON n.oid=c.relnamespace
 UNION ALL
 SELECT n.nspname,p.polname,'policy',p.oid,n.nspname FROM pg_policy p
 JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace
 UNION ALL
 SELECT n.nspname,o.oprname,'operator',o.oid,n.nspname FROM pg_operator o JOIN pg_namespace n ON n.oid=o.oprnamespace
 UNION ALL
 SELECT n.nspname,o.opcname,'opclass',o.oid,n.nspname FROM pg_opclass o JOIN pg_namespace n ON n.oid=o.opcnamespace
 UNION ALL
 SELECT n.nspname,o.opfname,'opfamily',o.oid,n.nspname FROM pg_opfamily o JOIN pg_namespace n ON n.oid=o.opfnamespace
 UNION ALL
 SELECT n.nspname,c.conname,'conversion',c.oid,n.nspname FROM pg_conversion c JOIN pg_namespace n ON n.oid=c.connamespace
 UNION ALL
 SELECT n.nspname,c.collname,'collation',c.oid,n.nspname FROM pg_collation c JOIN pg_namespace n ON n.oid=c.collnamespace
 UNION ALL
 SELECT n.nspname,c.cfgname,'text_config',c.oid,n.nspname FROM pg_ts_config c JOIN pg_namespace n ON n.oid=c.cfgnamespace
 UNION ALL
 SELECT n.nspname,c.dictname,'text_dictionary',c.oid,n.nspname FROM pg_ts_dict c JOIN pg_namespace n ON n.oid=c.dictnamespace
 UNION ALL
 SELECT n.nspname,c.prsname,'text_parser',c.oid,n.nspname FROM pg_ts_parser c JOIN pg_namespace n ON n.oid=c.prsnamespace
 UNION ALL
 SELECT n.nspname,c.tmplname,'text_template',c.oid,n.nspname FROM pg_ts_template c JOIN pg_namespace n ON n.oid=c.tmplnamespace
 UNION ALL
 SELECT n.nspname,s.stxname,'statistics',s.oid,n.nspname FROM pg_statistic_ext s JOIN pg_namespace n ON n.oid=s.stxnamespace
)
SELECT schema,name,kind FROM items
WHERE NOT (ns IN ('pg_catalog','information_schema','pg_toast') AND oid<16384)
UNION ALL SELECT '',nspname,'schema' FROM pg_namespace
 WHERE nspname NOT IN ('pg_catalog','information_schema','pg_toast')
UNION ALL SELECT '',oid::text,'large_object' FROM pg_largeobject_metadata
UNION ALL SELECT '',pubname,'publication' FROM pg_publication
UNION ALL SELECT '',subname,'subscription' FROM pg_subscription
UNION ALL SELECT '',evtname,'event_trigger' FROM pg_event_trigger
UNION ALL SELECT '',lanname,'language' FROM pg_language WHERE lanname NOT IN ('internal','c','sql','plpgsql')
UNION ALL SELECT '',fdwname,'foreign_data_wrapper' FROM pg_foreign_data_wrapper
UNION ALL SELECT '',srvname,'foreign_server' FROM pg_foreign_server
UNION ALL SELECT '',amname,'access_method' FROM pg_am WHERE oid>=16384
UNION ALL SELECT '',oid::text,'cast' FROM pg_cast WHERE oid>=16384
UNION ALL SELECT '',oid::text,'transform' FROM pg_transform WHERE oid>=16384
""")
EXTENSIONS = text("""
SELECT e.extname,n.nspname,e.extversion,e.extrelocatable,pg_get_userbyid(e.extowner)
FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace
""")
DEPENDENCIES = text("""
SELECT d.classid::regclass::text,
 CASE WHEN d.classid='pg_proc'::regclass THEN (SELECT proname FROM pg_proc WHERE oid=d.objid)
      WHEN d.classid='pg_language'::regclass THEN (SELECT lanname FROM pg_language WHERE oid=d.objid)
 END AS name,d.objsubid
FROM pg_depend d JOIN pg_extension e ON e.oid=d.refobjid
WHERE d.refclassid='pg_extension'::regclass AND d.deptype='e' AND e.extname='plpgsql'
""")


def expected_inventory(metadata,state,indexes=()):
    if state not in ('empty','helper','installed'):stop()
    expected={('', 'public','schema')}
    if state!='empty':expected|={('','db002_identity','schema'),('db002_identity','data_directory','routine')}
    if state=='installed':
        expected|={('public',name,'r') for name in (*metadata.tables,'alembic_version')}
        expected|={('public',f'{t.name}_{t.autoincrement_column.name}_seq','S') for t in metadata.tables.values() if t.autoincrement_column is not None}
        expected.add(('public','patient_mrn_seq','S'))
        expected|={('public',col.type.name,'type') for t in metadata.tables.values() for col in t.columns if getattr(col.type,'enums',None) is not None and getattr(col.type,'native_enum',False)}
        expected|={('public',name,'routine') for name in ('assign_and_protect_patient_mrn','validate_medical_review_revision_insert','reject_medical_review_revision_change')}
        expected|={('public',name,'trigger') for name in ('users_patient_mrn_guard','medical_review_revision_validate_insert','medical_review_revision_immutable_rows','medical_review_revision_immutable_truncate')}
        expected|=set(indexes)
    return expected


def verify_inventory(connection,metadata,state,admin_role,indexes=()):
    expected=expected_inventory(metadata,state,indexes)
    tables=list(metadata.tables)+['alembic_version'] if state=='installed' else []
    enums=[col.type.name for t in metadata.tables.values() for col in t.columns if getattr(col.type,'enums',None) is not None and getattr(col.type,'native_enum',False)] if state=='installed' else []
    actual=connection.execute(INVENTORY,{'tables':tables,'enums':enums}).all()
    if Counter(tuple(r) for r in actual)!=Counter(expected):stop()
    extensions=connection.execute(EXTENSIONS).all()
    if [tuple(r) for r in extensions]!=[('plpgsql','pg_catalog','1.0',False,admin_role)]:stop()
    deps=connection.execute(DEPENDENCIES).all()
    if Counter(tuple(r) for r in deps)!=Counter({('pg_proc','plpgsql_call_handler',0),('pg_proc','plpgsql_inline_handler',0),('pg_proc','plpgsql_validator',0),('pg_language','plpgsql',0)}):stop()


def verify_catalog(connection,metadata,admin_role):
    """All required catalog queries must succeed; never interpret failure as empty."""
    constraints=connection.execute(CONSTRAINTS).mappings().all()
    backing=verify_constraints(constraints,metadata)
    indexes=verify_indexes(connection.execute(INDEXES).mappings().all(),metadata,backing)
    verify_inventory(connection,metadata,'installed',admin_role,indexes)
    from scripts.linux_schema_behavior import verify_behavior
    verify_behavior(connection,metadata,constraints)
