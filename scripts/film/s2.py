import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
import bmesh
sc=reset()
R=6.0; NB=9; Y0=0.0
blk=principled('anod',(0.012,0.012,0.013),0.38,0.6)
blade_m=principled('blade',(0.02,0.019,0.018),0.28,0.85)
gold=principled('brass',(0.9,0.62,0.32),0.32,1.0)
# barrel: rings of baffles along -y? camera travels +y toward iris at y=Y0
for i in range(14):
    y=Y0-2.0-i*1.6
    bpy.ops.mesh.primitive_torus_add(location=(0,y,0),rotation=(math.pi/2,0,0),major_radius=R+0.55,minor_radius=0.22,major_segments=128,minor_segments=24)
    o=bpy.context.object; o.data.materials.append(gold if i%4==0 else blk)
    bpy.ops.object.shade_smooth()
bpy.ops.mesh.primitive_cylinder_add(vertices=128,radius=R+0.8,depth=30,location=(0,Y0-14,0),rotation=(math.pi/2,0,0),end_fill_type='NOTHING')
tube=bpy.context.object; tube.data.materials.append(stone('barrel',(0.05,0.045,0.04),3.0)); bpy.ops.object.shade_smooth()
for p in tube.data.polygons: p.flip() if False else None
# iris housing annulus
bpy.ops.mesh.primitive_cylinder_add(vertices=128,radius=R+0.8,depth=0.6,location=(0,Y0+0.35,0),rotation=(math.pi/2,0,0))
hous=bpy.context.object
bpy.ops.mesh.primitive_cylinder_add(vertices=128,radius=R,depth=2,location=(0,Y0+0.35,0),rotation=(math.pi/2,0,0))
cut=bpy.context.object
mod=hous.modifiers.new('b','BOOLEAN'); mod.object=cut; mod.operation='DIFFERENCE'
bpy.context.view_layer.objects.active=hous; bpy.ops.object.modifier_apply(modifier='b'); bpy.data.objects.remove(cut)
hous.data.materials.append(gold); bpy.ops.object.shade_smooth()
# numbered ring of f-stops engraved: small emissive ticks
tick=principled('tick',(1,0.85,0.6),0.4,0,(1,0.75,0.45),6)
for i in range(72):
    a=i/72*2*math.pi; r=R+0.5
    box('t',(r*math.cos(a),Y0+0.02,r*math.sin(a)),(0.03,0.05,0.22 if i%6==0 else 0.1),tick,rot=(0,-a+math.pi/2,0))
# blades
blades=[]
for i in range(NB):
    bm=bmesh.new()
    w=R*2.2; h=R*1.4
    vs=[bm.verts.new(v) for v in [(-w/2,0,0),(w/2,0,0),(w/2,0,h),(-w/2,0,h)]]
    bm.faces.new(vs); me=bpy.data.meshes.new('blade'); bm.to_mesh(me)
    o=bpy.data.objects.new('blade',me); sc.collection.objects.link(o); o.data.materials.append(blade_m)
    sol=o.modifiers.new('s','SOLIDIFY'); sol.thickness=0.04
    bev=o.modifiers.new('bv','BEVEL'); bev.width=0.012
    piv=bpy.data.objects.new('piv',None); sc.collection.objects.link(piv); o.parent=piv
    blades.append((piv,o,i))
def set_ap(r,twist):
    for piv,o,i in blades:
        th=i/NB*2*math.pi+twist
        piv.location=(0,Y0+0.1+0.012*i,0); piv.rotation_euler=(0,th,0)
        o.location=(0,0,r)
# light behind
bpy.ops.mesh.primitive_plane_add(size=40,location=(0,Y0+9,0),rotation=(math.pi/2,0,0)); bk=bpy.context.object
bk.data.materials.append(principled('glow',(1,0.8,0.55),1,0,(1,0.78,0.5),6))
SP=spot((0,Y0+7,0),(0,Y0-20,0),15000,70,col=(1,0.8,0.55),soft=0.05,blend=0.3); SP.data.shadow_maximum_resolution=0.0005
haze((0,Y0-12,0),(16,40,16),density=0.012,aniso=0.85)
area((0,Y0-4,5.5),(0,Y0,0),220,3,col=(1,0.85,0.7))
area((-4,Y0-4,-4),(0,Y0,0),80,3,col=(0.6,0.7,1))
area((0,Y0-26,0),(0,Y0,0),200,6,col=(0.5,0.6,0.9))
C=camera(28,2.8)
def cb(t,f):
    op=smooth((t-0.25)/0.55)
    set_ap(R*(0.05+0.97*op), op*0.55)
    z=Y0-24+ 26*(smooth(t)*0.6+t*0.4)
    C.location=(0.9*(1-smooth(t)),z,-0.6*(1-smooth(t))); look(C,(0,Y0+10,0),'Z')
    C.rotation_euler.rotate_axis('Z',0.35*(1-smooth(t)))
    C.data.dof.focus_distance=max(0.5,Y0-z)
a=args(); N=int(a[0]) if a else 70
only=set(map(int,a[1].split(','))) if len(a)>1 else None
render_range('s2',N,cb,only=only)
