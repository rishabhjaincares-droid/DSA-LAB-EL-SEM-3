"""Plot recorded measurements; run the C benchmark before refreshing this chart."""
import json
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

root=Path(__file__).resolve().parents[1]
data=json.loads((root/'docs/benchmark-results.json').read_text(encoding='utf-8-sig'))
plt.rcParams.update({'font.size':10,'axes.spines.top':False,'axes.spines.right':False})
fig,axes=plt.subplots(1,2,figsize=(11,4.2),layout='constrained')
x=list(range(len(data['heaps'])));width=.35
for offset,key,label,color in [(-width/2,'fibMs','Fibonacci heap','#168fa3'),(width/2,'binaryMs','Binary heap','#687d9a')]:
    bars=axes[0].bar([i+offset for i in x],[r[key] for r in data['heaps']],width,label=label,color=color)
    axes[0].bar_label(bars,fmt='%.2f',padding=3,fontsize=8)
axes[0].set_xticks(x,[f"{r['operations']:,}" for r in data['heaps']]);axes[0].set_xlabel('Operations (insert + extract)');axes[0].set_ylabel('Median wall time (ms)');axes[0].set_title('Event queues · allocation costs included');axes[0].legend(frameon=False)
rows=data['recompute'];axes[1].plot([r['nodes'] for r in rows],[r['medianMs'] for r in rows],'o-',color='#168fa3',label='Median')
axes[1].plot([r['nodes'] for r in rows],[r['maxMs'] for r in rows],'s--',color='#687d9a',label='Maximum')
axes[1].axhline(200,color='#b1791b',linestyle=':',label='200 ms target (1000 nodes)')
for r in rows:axes[1].annotate(f"{r['medianMs']:.2f}",(r['nodes'],r['medianMs']),xytext=(5,-14),textcoords='offset points',fontsize=8)
axes[1].set_xlabel('Nodes in sparse seeded grid');axes[1].set_ylabel('Recompute wall time (ms)');axes[1].set_title('Full failure recomputation');axes[1].legend(frameon=False)
for ax in axes:ax.grid(axis='y',alpha=.2);ax.set_axisbelow(True);ax.margins(y=.18)
fig.suptitle(f"GridGuard · measured C11 workloads · seed {data['seed']} · {data['repetitions']} trials")
fig.savefig(root/'docs/benchmark-chart.png',dpi=180)
fig.savefig(root/'docs/benchmark-chart.svg')
print('Wrote docs/benchmark-chart.png and .svg')
