"""Seeded benchmark CSVs, IEEE14 transport conversion, and the teaching demo."""
import argparse
import csv
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'data'

def write(name, nodes, edges):
    directory = ROOT / name
    directory.mkdir(parents=True, exist_ok=True)
    for filename, header, rows in [('nodes.csv', ['id','name','type','value_MW','priority'],nodes),
                                   ('edges.csv',['from','to','capacity_MW'],edges)]:
        with (directory / filename).open('w', newline='', encoding='utf-8') as f:
            w = csv.writer(f); w.writerow(header); w.writerows(rows)

def demo():
    nodes = [('P1','Plant P1','SOURCE',400,0)]
    nodes += [(f'S{i}',f'Substation S{i}','JUNCTION',0,0) for i in range(1,6)]
    nodes += [(f'J{i}',f'Feeder J{i}','JUNCTION',0,0) for i in range(1,9)]
    nodes += [('H1','Hospital Network','CONSUMER',12,1),('I1','Industrial Area','CONSUMER',70,2)]
    nodes += [(f'R{i}',f'Residential Area {i}','CONSUMER',v,3) for i,v in enumerate([20,40,30,35],1)]
    edges = [('P1','S1',160),('P1','S2',150),('S1','S3',100),('S2','S4',125),
             ('S3','S5',55),('S3','S4',25),('S4','S5',50),('S3','J1',30),('J1','H1',20),
             ('S4','J2',85),('J2','I1',80),('S1','J3',30),('J3','R1',30),
             ('S5','J4',50),('J4','R2',60),('S2','J5',40),('J5','R3',40),
             ('S4','J6',50),('J6','R4',45),('S3','J7',18),('J7','J6',18),
             ('S5','J8',15),('J8','J4',15)]
    write('demo',nodes,edges)

def random_grid(n, seed):
    rng=random.Random(seed)
    nodes=[]
    for i in range(n):
        kind='SOURCE' if i==0 else 'JUNCTION' if i%3==0 else 'CONSUMER'
        nodes.append((f'N{i}',f'Node {i}',kind,n*12 if i==0 else 0 if kind=='JUNCTION' else rng.randint(5,29),0 if kind!='CONSUMER' else 1+i%3))
    edges=[(f'N{(i-1)//2}',f'N{i}',rng.randint(30,209)) for i in range(1,n)]
    for _ in range(n):
        u,v=rng.sample(range(n),2);edges.append((f'N{u}',f'N{v}',rng.randint(30,209)))
    write(f'random{n}',nodes,edges)

def ieee14():
    # MATPOWER case14 bus Pd, generator Pmax, and all 20 branch endpoints.
    # Native buses are JUNCTIONs. Separate source/load terminals preserve buses
    # having both generation and consumption in this deliberately simpler schema.
    loads={2:21.7,3:94.2,4:47.8,5:7.6,6:11.2,9:29.5,10:9,11:3.5,12:6.1,13:13.5,14:14.9}
    generators={1:332.4,2:140,3:100,6:100,8:100}
    branches=[(1,2),(1,5),(2,3),(2,4),(2,5),(3,4),(4,5),(4,7),(4,9),(5,6),(6,11),(6,12),(6,13),(7,8),(7,9),(9,10),(9,14),(10,11),(12,13),(13,14)]
    nodes=[(f'B{i}',f'Bus {i}','JUNCTION',0,0) for i in range(1,15)]
    nodes += [(f'G{i}',f'Generator {i}','SOURCE',v,0) for i,v in generators.items()]
    nodes += [(f'L{i}',f'Load {i}','CONSUMER',v,3) for i,v in loads.items()]
    # rateA is unspecified (0 = unlimited). Use total active demand as a safe
    # transport upper bound, explicitly NOT a measured thermal line rating.
    cap=round(sum(loads.values()),3)
    edges=[(f'B{a}',f'B{b}',cap) for a,b in branches]
    edges += [(f'G{i}',f'B{i}',v) for i,v in generators.items()]
    edges += [(f'B{i}',f'L{i}',v) for i,v in loads.items()]
    write('ieee14',nodes,edges)

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--seed',type=int,default=42);args=parser.parse_args()
    demo();ieee14()
    for count in [100,1000,5000]: random_grid(count,args.seed)
    print('Wrote demo, ieee14 and seeded 100/1000/5000-node grids to',ROOT)
