import bpy, math, os, sys
from mathutils import Vector
HERE=os.path.dirname(os.path.abspath(__file__))
ASSETS='/Users/me/Developer/mine/thatxliner.github.io/src/assets'

def reset(res=(1280,720)):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene
    sc.render.engine='BLENDER_EEVEE'
    sc.render.resolution_x,sc.render.resolution_y=res
    ee=sc.eevee
    for k,v in dict(volumetric_tile_size='2',volumetric_samples=128,volumetric_end=80,volumetric_shadow_samples=32,taa_render_samples=48,use_raytracing=True,use_shadows=True,use_volumetric_shadows=True,shadow_ray_count=2,shadow_step_count=8,fast_gi_method='GLOBAL_ILLUMINATION').items():
        try: setattr(ee,k,v)
        except Exception as e: print('skip',k,e)
    try:
        ee.ray_tracing_options.resolution_scale='1'
    except Exception as e: print('skip rt',e)
    sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'
    sc.render.image_settings.file_format='PNG'
    w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True
    w.node_tree.nodes['Background'].inputs[0].default_value=(0.002,0.0018,0.0016,1)
    w.node_tree.nodes['Background'].inputs[1].default_value=1
    sc.render.film_transparent=False
    return sc

def look(o,target,up='Y'):
    o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z',up).to_euler()

def principled(name,col,rough,metal=0.0,emit=None,estr=0):
    m=bpy.data.materials.new(name); b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*col,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if emit: b.inputs['Emission Color'].default_value=(*emit,1); b.inputs['Emission Strength'].default_value=estr
    return m

def stone(name='stone',col=(0.2,0.165,0.13),scale=1.2,rough=0.82,wet=False):
    m=bpy.data.materials.new(name); nt=m.node_tree; N=nt.nodes; L=nt.links
    b=N['Principled BSDF']
    tc=N.new('ShaderNodeTexCoord'); n1=N.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value=scale; n1.inputs['Detail'].default_value=12; n1.inputs['Roughness'].default_value=0.62
    L.new(tc.outputs['Object'],n1.inputs['Vector'])
    vor=N.new('ShaderNodeTexVoronoi'); vor.inputs['Scale'].default_value=scale*1.6; vor.feature='DISTANCE_TO_EDGE'
    L.new(tc.outputs['Object'],vor.inputs['Vector'])
    ramp=N.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].color=(col[0]*0.45,col[1]*0.45,col[2]*0.45,1); ramp.color_ramp.elements[1].color=(*col,1)
    L.new(n1.outputs['Fac'],ramp.inputs[0]); L.new(ramp.outputs[0],b.inputs['Base Color'])
    bump=N.new('ShaderNodeBump'); bump.inputs['Strength'].default_value=0.55; bump.inputs['Distance'].default_value=0.04
    mix=N.new('ShaderNodeMath'); mix.operation='MULTIPLY_ADD'; mix.inputs[1].default_value=0.6
    L.new(vor.outputs['Distance'],mix.inputs[0]); L.new(n1.outputs['Fac'],mix.inputs[2])
    L.new(mix.outputs[0],bump.inputs['Height']); L.new(bump.outputs[0],b.inputs['Normal'])
    if wet:
        r=N.new('ShaderNodeMapRange'); r.inputs['To Min'].default_value=0.04; r.inputs['To Max'].default_value=0.35
        L.new(n1.outputs['Fac'],r.inputs[0]); L.new(r.outputs[0],b.inputs['Roughness'])
    else: b.inputs['Roughness'].default_value=rough
    return m

def box(name,loc,size,m,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(location=loc,rotation=rot); o=bpy.context.object; o.name=name; o.scale=[s/2 for s in size]
    bpy.ops.object.transform_apply(scale=True); o.data.materials.append(m); return o

def haze(center,size,density=0.03,aniso=0.55,col=(1,1,1)):
    bpy.ops.mesh.primitive_cube_add(location=center); v=bpy.context.object; v.name='haze'; v.scale=[s/2 for s in size]
    vm=bpy.data.materials.new('haze'); nt=vm.node_tree; nt.nodes.remove(nt.nodes['Principled BSDF'])
    pv=nt.nodes.new('ShaderNodeVolumePrincipled'); pv.inputs['Density'].default_value=density; pv.inputs['Anisotropy'].default_value=aniso; pv.inputs['Color'].default_value=(*col,1)
    nt.links.new(pv.outputs[0],nt.nodes['Material Output'].inputs['Volume']); v.data.materials.append(vm); return v

def spot(loc,target,energy,size_deg,col=(1,0.8,0.58),soft=0.02,blend=0.15):
    bpy.ops.object.light_add(type='SPOT',location=loc); L=bpy.context.object; L.data.energy=energy; L.data.spot_size=math.radians(size_deg); L.data.spot_blend=blend; L.data.color=col; L.data.shadow_soft_size=soft
    look(L,target); return L

def area(loc,target,energy,size,col=(1,1,1),shape='SQUARE',sy=None):
    bpy.ops.object.light_add(type='AREA',location=loc); L=bpy.context.object; L.data.energy=energy; L.data.color=col
    if sy: L.data.shape='RECTANGLE'; L.data.size=size; L.data.size_y=sy
    else: L.data.size=size
    look(L,target); return L

def image_mat(name,path,emit=0.0,rough=0.45):
    m=bpy.data.materials.new(name); nt=m.node_tree; N=nt.nodes; b=N['Principled BSDF']
    t=N.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(path); t.interpolation='Cubic'
    nt.links.new(t.outputs[0],b.inputs['Base Color']); b.inputs['Roughness'].default_value=rough
    if emit:
        nt.links.new(t.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=emit
    return m,t.image

def plane(name,loc,w,h,m,rot=(math.pi/2,0,0)):
    bpy.ops.mesh.primitive_plane_add(location=loc,rotation=rot); o=bpy.context.object; o.name=name; o.scale=(w/2,h/2,1)
    bpy.ops.object.transform_apply(scale=True); o.data.materials.append(m); return o

def camera(lens=35,fstop=2.8):
    bpy.ops.object.camera_add(); C=bpy.context.object; bpy.context.scene.camera=C; C.data.lens=lens
    C.data.dof.use_dof=True; C.data.dof.aperture_fstop=fstop; C.data.clip_start=0.01; C.data.clip_end=400
    return C

def smooth(t): t=max(0,min(1,t)); return t*t*(3-2*t)
def lerp(a,b,t): return [x+(y-x)*t for x,y in zip(a,b)]

def path(keys,t):
    """keys: list of (time, value-list); Catmull-Rom through values, time-eased per segment."""
    ts=[k[0] for k in keys]
    if t<=ts[0]: return list(keys[0][1])
    if t>=ts[-1]: return list(keys[-1][1])
    i=max(j for j in range(len(ts)-1) if ts[j]<=t)
    u=(t-ts[i])/(ts[i+1]-ts[i])
    P=[Vector(k[1]) for k in keys]
    p0=P[max(i-1,0)]; p1=P[i]; p2=P[i+1]; p3=P[min(i+2,len(P)-1)]
    u2,u3=u*u,u*u*u
    v=0.5*((2*p1)+(-p0+p2)*u+(2*p0-5*p1+4*p2-p3)*u2+(-p0+3*p1-3*p2+p3)*u3)
    return list(v)

def render_range(shot,frames,cb,outdir=None,only=None):
    sc=bpy.context.scene
    outdir=outdir or os.path.join(HERE,'out',shot); os.makedirs(outdir,exist_ok=True)
    for f in range(frames):
        if only is not None and f not in only: continue
        cb(f/(frames-1),f)
        sc.render.filepath=os.path.join(outdir,'%04d.png'%f)
        bpy.ops.render.render(write_still=True)

def args():
    a=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    return a
