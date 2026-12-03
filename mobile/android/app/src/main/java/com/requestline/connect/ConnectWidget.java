package com.requestline.connect;
import android.app.PendingIntent;import android.appwidget.*;import android.content.*;import android.graphics.*;import android.net.Uri;import android.view.View;import android.widget.RemoteViews;import java.net.*;import java.io.*;import org.json.JSONObject;
public class ConnectWidget extends AppWidgetProvider {
 public static final String BASE="https://requestline-ylof.onrender.com";
 static String handle(Context c){return c.getSharedPreferences("connect",0).getString("handle","");}
 static void setHandle(Context c,String h){c.getSharedPreferences("connect",0).edit().putString("handle",h).apply();}
 static byte[] get(String path,int max)throws Exception{HttpURLConnection con=(HttpURLConnection)new URL(BASE+path).openConnection();con.setConnectTimeout(3500);con.setReadTimeout(3500);con.setInstanceFollowRedirects(false);try{if(con.getResponseCode()!=200)throw new IOException("HTTP error");try(InputStream in=con.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] b=new byte[8192];int n;while((n=in.read(b))!=-1){if(out.size()+n>max)throw new IOException("Too large");out.write(b,0,n);}return out.toByteArray();}}finally{con.disconnect();}}
 static Bitmap bitmap(byte[] b){return BitmapFactory.decodeByteArray(b,0,b.length);}
 static void write(Context c,String name,byte[] data)throws Exception{try(FileOutputStream f=c.openFileOutput(name,0)){f.write(data);}}
 static byte[] read(Context c,String name)throws Exception{try(FileInputStream f=c.openFileInput(name);ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] b=new byte[8192];int n;while((n=f.read(b))!=-1)out.write(b,0,n);return out.toByteArray();}}
 @Override public void onUpdate(Context c,AppWidgetManager manager,int[] ids){if(ids.length==0)return;final PendingResult pending=goAsync();new Thread(()->{try{refresh(c,manager,ids);}finally{pending.finish();}}).start();}
 static void refresh(Context c,AppWidgetManager manager,int[] ids){String h=handle(c);RemoteViews v=new RemoteViews(c.getPackageName(),R.layout.connect_widget);String slug=h;JSONObject dj=null;Bitmap qr=null,photo=null;
 if(h.matches("[a-z0-9-]{3,35}")){try{byte[] data=get("/api/dj/"+h,262144);dj=new JSONObject(new String(data,"UTF-8")).getJSONObject("dj");write(c,h+"-profile",data);}catch(Exception e){try{dj=new JSONObject(new String(read(c,h+"-profile"),"UTF-8")).getJSONObject("dj");}catch(Exception ignored){}}
 if(dj!=null){slug=dj.optString("slug",h);if(!slug.matches("[a-z0-9-]{3,35}"))slug=h;String qkey=slug+"-qr.png";try{byte[] data=get("/widget-qr/"+slug+".png",262144);qr=bitmap(data);if(qr!=null)write(c,qkey,data);}catch(Exception e){try{qr=bitmap(read(c,qkey));}catch(Exception ignored){}}
 String photoUrl=dj.optString("photoUrl","");if(photoUrl.matches("/profile-photo/[a-z0-9-]+/[a-f0-9]{24}\\.jpg")){String key=photoUrl.substring(photoUrl.lastIndexOf('/')+1);try{byte[] data=get(photoUrl,524288);Bitmap p=bitmap(data);if(p!=null){photo=Bitmap.createScaledBitmap(p,96,96,true);write(c,key,data);}}catch(Exception e){try{Bitmap p=bitmap(read(c,key));if(p!=null)photo=Bitmap.createScaledBitmap(p,96,96,true);}catch(Exception ignored){}}}
 v.setTextViewText(R.id.name,dj.optString("name","DJ"));JSONObject p=dj.optJSONObject("profile");v.setTextViewText(R.id.headline,p!=null&&!p.optString("headline").isEmpty()?p.optString("headline"):"Digital business card");
 }else{v.setTextViewText(R.id.name,"Connect your DJ card");v.setTextViewText(R.id.headline,"Check connection / username");}}
 if(!h.equals(handle(c)))return;
 if(qr!=null){v.setImageViewBitmap(R.id.qr,qr);v.setViewVisibility(R.id.qr,View.VISIBLE);}if(photo!=null){v.setImageViewBitmap(R.id.photo,photo);v.setViewVisibility(R.id.photo,View.VISIBLE);}
 Intent tap=qr==null?new Intent(c,MainActivity.class):new Intent(Intent.ACTION_VIEW,Uri.parse(BASE+"/?dj="+slug));v.setOnClickPendingIntent(R.id.root,PendingIntent.getActivity(c,0,tap,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE));manager.updateAppWidget(ids,v);
 }
}
