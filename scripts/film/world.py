import sys,os,json; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
sc=reset()
TEX=os.path.join(HERE,'tex')
st=stone('wall',(0.21,0.18,0.15),0.9)
dk=stone('dwall',(0.1,0.088,0.075),1.1)
fl=stone('floor',(0.07,0.06,0.052),2.2,wet=True)
black=principled('frame',(0.012,0.011,0.01),0.35,0.2)
mat_w=principled('mat',(0.82,0.8,0.76),0.8)
# ---------- gallery hall y 0..46
HW=4.6; HH=10
box('hfloor',(0,22,-0.1),(HW*2,52,0.2),fl)
box('hwallL',(-HW-0.3,22,HH/2),(0.6,52,HH),st)
box('hwallR',(HW+0.3,22,HH/2),(0.6,52,HH),st)
box('hback',(0,-4,HH/2),(HW*2+1,0.6,HH),st)
# ceiling with skylight slits every 5m
for i in range(11):
    box('beam',(0,-2+i*5,HH+0.3),(HW*2+1,3.6,0.6),dk)
# end wall with doorway
box('endL',(-2.9,46.3,HH/2),(3.4,0.6,HH),st); box('endR',(2.9,46.3,HH/2),(3.4,0.6,HH),st); box('endT',(0,46.3,7.6),(2.4,0.6,4.8),st)
prints=[('october',-1,7),('rosewater',1,13),('counterweight',-1,19),('homeward',1,25),('steeple',-1,31),('fallen-light',1,37)]
meta=[]
for name,side,y in prints:
    m,img=image_mat(name,os.path.join(TEX,name+'.jpg'),rough=0.55)
    w,h=img.size; ar=w/h
    H=2.5 if ar<1 else min(2.2,3.6/ar); W=H*ar
    x=side*(HW-0.06); rz=-side*math.pi/2
    cz=2.3
    box('fr',(x,y,cz),(0.08,W+0.36,H+0.36),black)
    plane('matp',(x-side*0.045,y,cz),W+0.24,H+0.24,mat_w,rot=(math.pi/2,0,rz))
    plane('ph',(x-side*0.05,y,cz),W,H,m,rot=(math.pi/2,0,rz))
    # sun beam through skylight onto print
    spot((-side*2.6,y-0.6,HH+3),(x,y,cz+0.2),70000,17,col=(1,0.84,0.64),soft=0.3,blend=0.75)
    meta.append(dict(name=name,y=y,side=side))
haze((0,22,HH/2),(HW*2,52,HH+0.5),density=0.022,aniso=0.7)
area((0,-3,6),(0,20,2),2500,6,col=(1,0.9,0.8))
area((0,22,HH-0.5),(0,22,0),900,4,col=(1,0.92,0.85),sy=48)
# ---------- flooded chamber y 47..75
CY0=47; CY1=75; CW=13; CH=16; OC=(0,62)
box('cfloor',(0,61,-0.6),(CW*2,30,0.2),dk)
water=principled('water',(0.01,0.012,0.014),0.02,0)
wn=water.node_tree.nodes; wt=wn.new('ShaderNodeTexNoise'); wt.inputs['Scale'].default_value=1.4; wt.inputs['Detail'].default_value=4
wb=wn.new('ShaderNodeBump'); wb.inputs['Strength'].default_value=0.05
water.node_tree.links.new(wt.outputs['Fac'],wb.inputs['Height']); water.node_tree.links.new(wb.outputs[0],wn['Principled BSDF'].inputs['Normal'])
plane('water',(0,61,-0.02),CW*2,30,water,rot=(0,0,0))
box('cwallL',(-CW-0.3,61,CH/2),(0.6,30,CH),st); box('cwallR',(CW+0.3,61,CH/2),(0.6,30,CH),st)
box('cback',(0,CY1+0.3,CH/2),(CW*2+1,0.6,CH),st)
box('cfront',(0,46.9,CH/2+5),(CW*2+1,0.6,CH-10),st)
box('cfrontL',(-8.6,46.9,5),(8.8,0.6,10),st); box('cfrontR',(8.6,46.9,5),(8.8,0.6,10),st)
# ceiling with oculus
bpy.ops.mesh.primitive_cube_add(location=(0,61,CH+0.5)); ceil=bpy.context.object; ceil.scale=(CW+1,15.5,0.5)
bpy.ops.mesh.primitive_cylinder_add(vertices=96,radius=3.2,depth=4,location=(OC[0],OC[1],CH+0.5)); hole=bpy.context.object
md=ceil.modifiers.new('b','BOOLEAN'); md.object=hole; md.operation='DIFFERENCE'
bpy.context.view_layer.objects.active=ceil; bpy.ops.object.modifier_apply(modifier='b'); bpy.data.objects.remove(hole)
ceil.data.materials.append(dk)
bpy.ops.mesh.primitive_torus_add(location=(OC[0],OC[1],CH-0.05),major_radius=3.35,minor_radius=0.18,major_segments=128)
gold=principled('brass',(0.9,0.62,0.32),0.3,1.0); bpy.context.object.data.materials.append(gold)
# pillars
for x in (-9,9):
    for y in (52,62,72):
        bpy.ops.mesh.primitive_cylinder_add(vertices=48,radius=0.7,depth=CH,location=(x,y,CH/2-0.6)); bpy.context.object.data.materials.append(st); bpy.ops.object.shade_smooth()
def screen(name,loc,w,h,rz,estr=3.2,thick=0.22):
    m,img=image_mat(name,os.path.join(TEX,name+'.jpg'),emit=estr,rough=0.25)
    b=box('bez',loc,(w+0.3,thick,h+0.3),black,rot=(0,0,rz))
    off=Vector((0,-thick/2-0.005,0)); off.rotate(mathutils.Euler((0,0,rz)))
    plane(name,Vector(loc)+off,w,h,m,rot=(math.pi/2,0,rz))
import mathutils
# Quillium centre, Billion phones flanking
screen('quillium-revision',(0,70.5,3.4),6.6,6.6*1500/2336,0,estr=0.55)
screen('billion-feed',(-6.6,66.5,3.3),2.6,2.6*2688/1242,math.radians(-28),estr=1.5,thick=0.3)
screen('billion-browse',(6.6,66.5,3.3),2.6,2.6*2688/1242,math.radians(28),estr=1.5,thick=0.3)
apps=['zenkoverse','grindion','nerdlens','inkbout','hologram','youremagic']
for i,a in enumerate(apps):
    side=-1 if i<3 else 1; j=i%3
    y=53.5+j*4.6
    screen(a,(side*(CW-0.25),y,2.6),3.2,2.0,-side*math.pi/2,estr=1.6,thick=0.12)
haze((0,61,CH/2),(CW*2,28,CH+0.5),density=0.018,aniso=0.75)
moon=spot((OC[0]+1.5,OC[1]-3,CH+14),(0,61,0),2500,12,col=(0.72,0.8,1.0),soft=0.1,blend=0.3)
area((0,73,9),(0,60,0),120,8,col=(0.7,0.75,1))
# ---------- sky through oculus
m,img=image_mat('orion',os.path.join(TEX,'orion.jpg'),emit=0.7)
w,h=img.size
plane('sky',(8.4,52.2,70),96,96*h/w,m,rot=(0,0,0))
# a little starfill around
bpy.ops.mesh.primitive_plane_add(size=600,location=(0,61,71)); bg=bpy.context.object; bg.data.materials.append(principled('night',(0,0,0),1,0,(0,0,0),0))
C=camera(32,2.8)
keys=[(0,(0,-1.5,1.65)),(0.05,(0.6,3,1.65)),(0.1,(-0.4,9.5,1.7)),(0.15,(0.6,15.5,1.7)),(0.2,(-0.4,21.5,1.7)),(0.25,(0.6,27.5,1.7)),(0.3,(-0.4,33.5,1.7)),(0.36,(0.1,41,1.7)),(0.47,(0,50,1.6)),(0.66,(0,58.5,1.9)),(0.8,(0,61.2,4.0)),(1,(0,62,40))]
tgs=[(0,(0,12,2.0)),(0.05,(-4,8,2.2)),(0.1,(4,14,2.2)),(0.15,(-4,20,2.2)),(0.2,(4,26,2.2)),(0.25,(-4,32,2.2)),(0.3,(4,38,2.2)),(0.36,(0,60,2.6)),(0.47,(0,70,3.2)),(0.66,(0,70,3.6)),(0.8,(0,63.5,40)),(1,(0,62.02,90))]
def cb(t,f):
    sc.view_settings.exposure=4.5*(1-smooth(t/0.05))
    C.location=path(keys,t); look(C,path(tgs,t))
    C.data.lens=32-6*smooth((t-0.7)/0.3)
    C.data.dof.focus_distance=4.2 if t<0.33 else 12
a=args(); N=int(a[0]) if a else 330
only=set(map(int,a[1].split(','))) if len(a)>1 else None
json.dump(meta,open(os.path.join(HERE,'prints.json'),'w'))
render_range('world',N,cb,only=only)
