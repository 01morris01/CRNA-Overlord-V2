"""r3/measure_body.py: body circumferences of p25 at the flat and posed shapes (convex hull of the plane section of skin_body, arms left out).
     python3 tools/people/hero/r3/measure_body.py POSES.json OUT.json   (POSES.json from r3/export_poses.py; needs numpy and scipy)"""
import json, numpy as np, sys
from scipy.spatial import ConvexHull
D=json.load(open(sys.argv[1])); M={m['name']:(i,m) for i,m in enumerate(D['meshes'])}
C=lambda a: np.stack([a[...,0],-a[...,2],a[...,1]],-1)
def fr(pose,n,k=-1): i,m=M[n]; return C(np.array(D['poses'][pose]['frames'][k][i]).reshape(-1,3))
F=np.array(M['skin_body'][1]['index']).reshape(-1,3)
def section(V,p,n):
    d=(V-p)@n; segs=[]
    for f in F:
        s=d[f]; 
        if s.min()>0 or s.max()<0: continue
        pts=[]
        for a,b in ((0,1),(1,2),(2,0)):
            if (s[a]>0)!=(s[b]>0): t=s[a]/(s[a]-s[b]); pts.append(V[f[a]]+t*(V[f[b]]-V[f[a]]))
        if len(pts)==2: segs.append(pts)
    return np.array(segs)
def armmask(V,J):
    m=np.zeros(len(V),bool)
    for sd in 'LR':
        ch=[J['upperarm01.'+sd],J['lowerarm01.'+sd],J['wrist.'+sd]]; ch.append(ch[2]+(ch[2]-ch[1])*0.6)
        for a,b in zip(ch[:-1],ch[1:]):
            d=b-a; t=np.clip(((V-a)@d)/(d@d),0,1); m|=np.linalg.norm(V-(a+t[:,None]*d),axis=1)<0.075
    return m
out={}
for pose in ('supine','sitting','lateral'):
    V=fr(pose,'skin_body'); J={k:C(np.array(v)) for k,v in D['poses'][pose]['joints'].items()}; am=armmask(V,J)
    Vx=V.copy(); Vx[am]=np.nan
    hip=(J['upperleg01.L']+J['upperleg01.R'])/2
    lv={'chest (spine01)':(J['spine01'],J['neck01']-J['spine03']),'waist (spine03)':(J['spine03'],J['spine01']-J['spine05']),'hips (hip joints)':(hip,J['spine01']-hip)}
    out[pose]={}
    for name,(p,n) in lv.items():
        n=n/np.linalg.norm(n); S=section(Vx,p,n); S=S[~np.isnan(S).any(axis=(1,2))].reshape(-1,3)
        u=np.cross(n,[1,0,0]); u/=np.linalg.norm(u); w=np.cross(n,u); P2=np.c_[(S-p)@u,(S-p)@w]
        h=ConvexHull(P2); out[pose][name]=round(float(h.area),3)
    print(pose, out[pose])
json.dump(out,open(sys.argv[2],'w'),indent=1)
