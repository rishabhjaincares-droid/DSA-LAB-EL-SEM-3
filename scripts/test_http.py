"""Integration checks against the real C HTTP server (stdlib only).
Run from repository root after starting build/gridguard on localhost:8080.
"""
import json
import math
import socket
import time
import urllib.error
import urllib.request
from pathlib import Path

BASE='http://127.0.0.1:8080'
SCHEMA=json.loads(Path('docs/state.schema.json').read_text(encoding='utf-8'))

def validate(value, rule, path='$'):
    """Check the explicit subset used by this State contract, without dependencies."""
    if '$ref' in rule: rule=SCHEMA['$defs'][rule['$ref'].rsplit('/',1)[1]]
    if 'const' in rule: assert value==rule['const'],path
    if 'enum' in rule: assert value in rule['enum'],path
    kind=rule.get('type')
    if kind=='object':
        assert isinstance(value,dict),path
        assert set(rule['required'])<=set(value),path
        assert not rule.get('additionalProperties') and set(value)<=set(rule['properties']),path
        for key,x in value.items(): validate(x,rule['properties'][key],path+'.'+key)
    elif kind=='array':
        assert isinstance(value,list),path
        for i,x in enumerate(value): validate(x,rule['items'],f'{path}[{i}]')
    elif kind=='string': assert isinstance(value,str),path
    elif kind=='boolean': assert type(value) is bool,path
    elif kind in ('number','integer'):
        assert type(value) in (int,float) and math.isfinite(value),path
        if kind=='integer': assert value==int(value),path
        if 'minimum' in rule: assert value>=rule['minimum'],path

def request(path, body=None, expected=200, raw=None):
    data=raw if raw is not None else None if body is None else json.dumps(body).encode()
    req=urllib.request.Request(BASE+'/api/'+path,data=data,headers={'Content-Type':'application/json'})
    try:
        with urllib.request.urlopen(req,timeout=60) as r:
            code=r.status; result=json.load(r)
    except urllib.error.HTTPError as e:
        code=e.code; result=json.load(e)
    assert code==expected,(path,code,result)
    if code==200 and result.get('version')==1: validate(result,SCHEMA)
    return result

def close(a,b): assert math.isclose(a,b,abs_tol=1e-5),(a,b)

def conservation(s):
    net={n['id']:0. for n in s['nodes']}
    for e in s['edges']:
        assert abs(e['flowMW'])<=e['capacityMW']+1e-5
        if not e['active']: close(e['flowMW'],0)
        net[e['from']]-=e['flowMW'];net[e['to']]+=e['flowMW']
    for n in s['nodes']:
        if n['type']=='SOURCE':
            assert -1e-5<=-net[n['id']]<=n['baseMW']+1e-5
        else: close(net[n['id']],n['suppliedMW'])
        if n['type']=='CONSUMER': assert -1e-5<=n['suppliedMW']<=n['demandMW']+1e-5
    close(sum(n['suppliedMW'] for n in s['consumers']),s['summary']['suppliedMW'])

def main():
    s=request('setup',{'dataset':'demo'});assert s['summary']['nodes']==20
    close(s['summary']['demandMW'],207);close(s['summary']['suppliedMW'],207);conservation(s)
    assert len(s['forecast']['points'])==25
    assert request('status')['consumers']==s['consumers']
    v=request('vulnerabilities');assert v['nodes'] and v['bridges']
    s=request('fail',{'type':'node','id':'S4'});conservation(s)
    c={n['id']:n for n in s['consumers']}
    close(c['H1']['suppliedMW'],12);close(c['I1']['suppliedMW'],0);close(c['R4']['suppliedMW'],18)
    assert s['summary']['islands']==2 and s['repairs'][0]['status']=='IN_PROGRESS'
    assert any(e['rerouted'] for e in s['edges'])
    assert any(n['id']=='J2' and n['status']=='DISCONNECTED' for n in s['nodes'])
    request('fail',{'type':'node','id':'S4'},409)
    request('fail',{'type':'node','id':'missing'},404)
    request('repair',{'id':'S4'},409)
    request('spike',{'fromArea':3,'toArea':7,'percent':20},400)
    request('spike',{'fromArea':1.5,'toArea':2,'percent':20},400)
    request('play',{'playing':'false'},400)
    request('play',{'speed':4},400)
    request('fail',raw=b'{"type":"node","id":"S4",}',expected=400)
    structures=request('structures');assert structures['rbTree']['root']
    assert structures['eventQueue']['size']>=2
    assert sum(x['parent'] is None for x in structures['eventQueue']['nodes'])>0
    s=request('step',{});conservation(s);close(s['summary']['suppliedMW'],207)
    s=request('spike',{'fromArea':3,'toArea':6,'percent':20});close(s['summary']['demandMW'],232)
    close(s['before']['demandMW'],207)
    request('reset',{})
    s=request('fail',{'type':'edge','id':'E1'});assert not s['edges'][0]['active'];conservation(s)
    request('step',{})
    for dataset,nodes in [('ieee14',30),('random100',100),('random1000',1000),('random5000',5000)]:
        s=request('setup',{'dataset':dataset});assert s['summary']['nodes']==nodes;conservation(s)
        # Fault on a real loaded CSV grid, distinct from the synthetic benchmark.
        s=request('fail',{'type':'edge','id':'E1'});conservation(s)
        if nodes==1000: print('Loaded 1000-node CSV fault recompute:',s['summary']['recomputeMs'],'ms')
    demo=Path('data/demo')
    body={'nodesCsv':(demo/'nodes.csv').read_text(),'edgesCsv':(demo/'edges.csv').read_text()}
    s=request('import',body);assert s['dataset']=='custom';conservation(s)
    invalid=dict(body,edgesCsv=body['edgesCsv']+'P1,UNKNOWN,30\n')
    request('import',invalid,400);s=request('grid');assert s['dataset']=='custom' and s['summary']['nodes']==20
    request('reset',{});close(request('grid')['summary']['demandMW'],207)
    request('import',{'nodesCsv':'nonsense','edgesCsv':''},400)
    for invalid_nodes in [
        body['nodesCsv'].replace('400,0','NaN,0'),
        body['nodesCsv'].replace('400,0','1e308,0'),
        body['nodesCsv'].replace('CONSUMER,12,1','CONSUMER,12,9'),
        body['nodesCsv']+'S4,Duplicate,JUNCTION,0,0\n',
        body['nodesCsv'].replace('id,name,type,value_MW,priority','wrong,header'),
    ]: request('import',dict(body,nodesCsv=invalid_nodes),400)
    s=request('demo',{});assert s['playing']
    request('play',{'playing':False})
    request('step',{});request('step',{});s=request('step',{})
    assert any(e['kind']=='DEMO_COMPLETE' for e in s['events']);conservation(s)
    close(s['summary']['suppliedMW'],s['summary']['demandMW'])
    request('reset',{})
    s=request('play',{'playing':True,'speed':5});start=s['time'];time.sleep(.15)
    s=request('play',{'playing':False});assert s['time']>start
    start=s['time'];time.sleep(.05);close(request('grid')['time'],start)
    request('report');request('events');request('does-not-exist',expected=404)
    with urllib.request.urlopen(BASE+'/') as r: assert b'GridGuard' in r.read()
    with socket.create_connection(('127.0.0.1',8080)) as sock:
        sock.sendall(b'POST /api/reset HTTP/1.1\r\nHost: localhost\r\nContent-Length: 3000000\r\n\r\n')
        assert b'413' in sock.recv(1024)
    request('setup',{'dataset':'demo'})
    print('HTTP integration passed: allocation/conservation, faults, priority, repair, spike, imports, all datasets, playback, demo and errors.')

if __name__=='__main__': main()
