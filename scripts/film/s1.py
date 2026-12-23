import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
import mathutils
sc=reset()
def imp(fn):
    before=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.join(HERE,fn)); return [o for o in bpy.data.objects if o not in before]
rig=bpy.data.objects.new('rig',None); sc.collection.objects.link(rig)
groups={}
for fn,y in [('r7.glb',0),('adapter.glb',-0.53),('35.glb',-(0.53-0.088+24/55))]:
    objs=imp(fn); groups[fn]=objs; holder=bpy.data.objects.new(fn,None); sc.collection.objects.link(holder); holder.parent=rig; holder.location=(0,y,0)
    for o in objs:
        if o.parent is None: o.parent=holder
S=0.105
rig.scale=(S,S,S); rig.rotation_euler=(0,0,math.radians(180)); rig.location=(0,0,0.92)
bpy.context.view_layer.update()
mn=Vector((1e9,)*3); mx=-mn
for o in sc.objects:
    if o.type=='MESH':
        for c in o.bound_box:
            w=o.matrix_world@Vector(c); mn=Vector(map(min,mn,w)); mx=Vector(map(max,mx,w))
print('RIG',mn,mx)
lmn=Vector((1e9,)*3); lmx=-lmn
for o in groups['35.glb']:
    if o.type=='MESH':
        for c in o.bound_box:
            w=o.matrix_world@Vector(c); lmn=Vector(map(min,lmn,w)); lmx=Vector(map(max,lmx,w))
lens_front=Vector(((lmn.x+lmx.x)/2,lmx.y,(lmn.z+lmx.z)/2)); print('FRONT',lens_front,lmn,lmx)
rig.location.x-=lens_front.x; lens_front.x=0
# make rig sit on plinth
dz=0.76-mn.z; rig.location.z+=dz; lens_front.z+=dz
st=stone('stone',(0.23,0.19,0.15),1.4)
dark=stone('dstone',(0.12,0.1,0.085),0.9)
box('floor',(0,0,-0.1),(60,60,0.2),stone('floor',(0.06,0.05,0.043),2.5,wet=True))
box('plinth',(0,0,0.38),(0.62,0.62,0.76),st)
box('plinthcap',(0,0,0.775),(0.68,0.68,0.03),st)
# chamber: back wall with tall opening slit, pillars
for x in (-5,-2.6,2.6,5):
    box('pil',(x,-4.5,5),(0.9,0.9,10),dark)
box('back',(0,-6,6),(30,0.6,12),dark)
box('sideL',(-7,0,6),(0.6,30,12),dark)
box('sideR',(7,0,6),(0.6,30,12),dark)
box('ceilL',(-4.5,0,12.2),(6,30,0.4),dark); box('ceilR',(4.5,0,12.2),(6,30,0.4),dark)  # slot in roof
haze((0,0,6),(14,24,12.4),density=0.035,aniso=0.75)
lf=lens_front.copy()
spot((1.6,-2.2,14),(0,0,0.9),60000,6,col=(1,0.78,0.52),soft=0.04)
area((0,-5.4,9),(0,0,4),60,4,col=(1,0.75,0.5))
AL=area((-2.2,2.4,1.6),(0,0,1),22,2.2,col=(0.55,0.68,1)); AL.data.shape='DISK'
area((2.0,1.0,0.4),(0,0,0.95),6,0.6,col=(1,0.85,0.7))
C=camera(40,2.2)
keys=[(0,(1.6,4.2,1.55)),(0.45,(0.9,2.1,1.18)),(0.8,(0.08,0.9,lf.z+0.02)),(1,(0,lf.y+0.045,lf.z))]
tg=[(0,(0.62,0.2,1.12)),(0.5,(0.16,0,lf.z+0.02)),(1,(0,lf.y-0.2,lf.z))]
def cb(t,f):
    e=smooth(t)*0.25+t*0.75
    C.location=path(keys,e); look(C,path(tg,e))
    C.data.dof.focus_distance=max(0.02,(Vector(C.location)-lf).length)
    C.data.lens=40+18*smooth((t-0.5)/0.5)
a=args(); N=int(a[0]) if a else 100
only=set(map(int,a[1].split(','))) if len(a)>1 else None
render_range('s1',N,cb,only=only)
