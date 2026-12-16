"""Export the transport contract to JSON Schema; no simulation logic."""
import json
from pathlib import Path

def obj(properties, required=None):
    return {'type':'object','properties':properties,'required':list(properties) if required is None else required,'additionalProperties':False}
def arr(items): return {'type':'array','items':items}
def ref(name): return {'$ref':'#/$defs/'+name}
S={'type':'string'};N={'type':'number','minimum':0};I={'type':'integer','minimum':0};B={'type':'boolean'}
status={'enum':['RESTORED','LIMITED','DISCONNECTED']}
defs={}
defs['Node']=obj(dict(id=S,name=S,type={'enum':['SOURCE','JUNCTION','CONSUMER']},baseMW=N,demandMW=N,suppliedMW=N,priority=I,area=I,failed=B,island={'type':'integer','minimum':-1},status=status))
defs['Edge']=obj(dict(id=S,**{'from':S},to=S,capacityMW=N,flowMW={'type':'number'},failed=B,active=B,utilizationPercent=N,rerouted=B))
defs['Summary']=obj({**{k:I for k in ['nodes','edges','islands','failed']},**{k:N for k in ['sourceMW','demandMW','suppliedMW','shedMW','coveragePercent','recomputeMs','reserveMW','generationUsePercent','cascadeThresholdPercent']},'cascadeEnabled':B})
defs['Event']=obj(dict(time=N,clock=S,kind=S,message=S))
defs['Repair']=obj(dict(id=S,type={'enum':['node','edge']},start={'type':'number','minimum':-1},due={'type':'number','minimum':-1},status={'enum':['QUEUED','IN_PROGRESS','COMPLETE']}))
defs['History']=obj(dict(time=N,demandMW=N,suppliedMW=N))
defs['BeforeConsumer']=obj(dict(id=S,demandMW=N,suppliedMW=N,status=status))
defs['Before']=obj(dict(time=N,demandMW=N,suppliedMW=N,coveragePercent=N,consumers=arr(ref('BeforeConsumer'))))
defs['Forecast']=obj(dict(points=arr(obj(dict(time=N,demandMW=N,clock=S))),peakMW=N,peakClock=S))
defs['FaultRequest']=obj(dict(type={'enum':['node','edge']},id=S))
defs['SpikeRequest']=obj(dict(fromArea={'type':'integer','minimum':1},toArea={'type':'integer','minimum':1},percent={'type':'number','minimum':0,'maximum':100}))
defs['ImportRequest']=obj(dict(nodesCsv=S,edgesCsv=S))
state=obj(dict(version={'const':1},revision=I,dataset=S,time=N,clock=S,playing=B,speed={'enum':[1,2,5]},scenario=S,health=S,summary=ref('Summary'),nodes=arr(ref('Node')),edges=arr(ref('Edge')),consumers=arr(ref('Node')),events=arr(ref('Event')),repairs=arr(ref('Repair')),history=arr(ref('History')),before=ref('Before'),forecast=ref('Forecast'),notices=arr(S)))
schema={'$schema':'https://json-schema.org/draft/2020-12/schema','$id':'https://gridguard.local/state.schema.json','title':'GridGuard State v1',**state,'$defs':defs}
if __name__=='__main__':
    target=Path(__file__).resolve().parents[1]/'docs/state.schema.json'
    target.write_text(json.dumps(schema,indent=2)+'\n',encoding='utf-8')
    print(target)
