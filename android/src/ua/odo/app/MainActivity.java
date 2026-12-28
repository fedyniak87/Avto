package ua.odo.app;
import android.Manifest;import android.app.*;import android.content.*;import android.content.pm.PackageManager;import android.graphics.Bitmap;import android.graphics.Color;import android.net.Uri;import android.os.*;import android.provider.MediaStore;import android.util.Base64;import android.view.*;import android.webkit.*;import android.widget.Toast;
import java.io.*;import java.util.*;
/** Оболонка: відкриває Odo із сайту, тож оновлення сайту приходять самі. */
public class MainActivity extends Activity{
 static final String HOST="fedyniak87.github.io",PATH="/Avto/",START="https://"+HOST+PATH;
 static final int PICK=1,ASK_FILE=2,ASK_CAM=3;
 WebView w;String bridge="";ValueCallback<Uri[]> pick;WebChromeClient.FileChooserParams params;PermissionRequest cam;File photo;
 static boolean ours(Uri u){return "https".equals(u.getScheme())&&HOST.equals(u.getHost())&&u.getPath()!=null&&u.getPath().startsWith(PATH);}
 boolean uk(){return !"en".equals(Locale.getDefault().getLanguage());}
 boolean camOk(){return checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED;}
 void say(String a,String b){Toast.makeText(this,uk()?a:b,Toast.LENGTH_LONG).show();}
 protected void onCreate(Bundle b){super.onCreate(b);
  try{InputStream i=getAssets().open("bridge.js");ByteArrayOutputStream o=new ByteArrayOutputStream();byte[] q=new byte[8192];int n;while((n=i.read(q))>0)o.write(q,0,n);bridge=o.toString("UTF-8");}catch(IOException e){}
  File[] old=Files.dir(this).listFiles();if(old!=null)for(File f:old)if(System.currentTimeMillis()-f.lastModified()>864e5)f.delete();
  w=new WebView(this);w.setBackgroundColor(0xff262834);setContentView(w);WebSettings s=w.getSettings();
  s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setDatabaseEnabled(true);s.setMediaPlaybackRequiresUserGesture(false);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setTextZoom(100);s.setSupportZoom(false);
  w.setOverScrollMode(View.OVER_SCROLL_NEVER);w.addJavascriptInterface(new Bridge(),"OdoApp");
  w.setWebViewClient(new WebViewClient(){
   public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return away(r.getUrl());}
   public boolean shouldOverrideUrlLoading(WebView v,String u){return away(Uri.parse(u));}
   public void onPageFinished(WebView v,String u){if(ours(Uri.parse(u)))v.evaluateJavascript(bridge,null);}
   public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError e){if(!r.isForMainFrame())return;
    v.loadDataWithBaseURL(null,"<meta name=viewport content='width=device-width'><body style='background:#262834;color:#fff;font:18px sans-serif;display:grid;place-content:center;text-align:center;height:90vh;gap:20px'><div>"+(uk()?"Для першого запуску потрібен інтернет":"The first launch needs internet")+"</div><a href='"+START+"' style='background:#0a6fdc;color:#fff;padding:14px;border-radius:12px;text-decoration:none'>"+(uk()?"Спробувати ще раз":"Try again")+"</a>","text/html; charset=utf-8","utf-8",null);}
  });
  w.setWebChromeClient(new WebChromeClient(){
   public boolean onJsConfirm(WebView v,String u,String m,final JsResult r){new AlertDialog.Builder(MainActivity.this).setMessage(m)
     .setPositiveButton(uk()?"Так":"Yes",new DialogInterface.OnClickListener(){public void onClick(DialogInterface d,int i){r.confirm();}})
     .setNegativeButton(uk()?"Ні":"No",new DialogInterface.OnClickListener(){public void onClick(DialogInterface d,int i){r.cancel();}})
     .setOnCancelListener(new DialogInterface.OnCancelListener(){public void onCancel(DialogInterface d){r.cancel();}}).show();return true;}
   public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> c,FileChooserParams p){if(pick!=null)pick.onReceiveValue(null);pick=c;params=p;
    if(!camOk()&&hasCam())requestPermissions(new String[]{Manifest.permission.CAMERA},ASK_FILE);else choose();return true;}
   public void onPermissionRequest(final PermissionRequest r){runOnUiThread(new Runnable(){public void run(){boolean video=false;for(String x:r.getResources())video|=PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(x);
    if(!video||!HOST.equals(r.getOrigin().getHost())){r.deny();return;}cam=r;if(camOk())grant(true);else requestPermissions(new String[]{Manifest.permission.CAMERA},ASK_CAM);}});}
  });
  if(b==null||w.restoreState(b)==null)w.loadUrl(START);}
 boolean hasCam(){return getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY);}
 void grant(boolean ok){PermissionRequest r=cam;cam=null;if(r==null)return;if(ok)r.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});else r.deny();}
 // чужі адреси відкриває звичайний браузер, щоб сторонній сайт не дістався до OdoApp
 boolean away(Uri u){if(ours(u))return false;try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(RuntimeException e){}return true;}
 // галерея, файли або нове фото з камери
 void choose(){ArrayList<String> t=new ArrayList<String>();for(String a:params.getAcceptTypes())for(String x:a.split(","))if(x.trim().contains("/"))t.add(x.trim());
  Intent g=new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(t.size()==1?t.get(0):"*/*");if(t.size()>1)g.putExtra(Intent.EXTRA_MIME_TYPES,t.toArray(new String[0]));
  g.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE);
  Intent c=Intent.createChooser(g,uk()?"Фото або файл":"Photo or file");photo=null;
  if(camOk()&&hasCam()){photo=new File(Files.dir(this),"photo-"+System.currentTimeMillis()+".jpg");Uri u=Files.uri(photo);
   Intent p=new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT,u).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_READ_URI_PERMISSION);p.setClipData(ClipData.newRawUri("",u));
   c.putExtra(Intent.EXTRA_INITIAL_INTENTS,new Parcelable[]{p});}
  try{startActivityForResult(c,PICK);}catch(RuntimeException e){done(null);}}
 void done(Uri[] u){if(pick!=null)pick.onReceiveValue(u);pick=null;params=null;}
 protected void onActivityResult(int q,int r,Intent d){if(q!=PICK)return;ArrayList<Uri> L=new ArrayList<Uri>();
  if(r==RESULT_OK){if(d!=null&&d.getClipData()!=null)for(int i=0;i<d.getClipData().getItemCount();i++){Uri u=d.getClipData().getItemAt(i).getUri();if(u!=null)L.add(u);}else if(d!=null&&d.getData()!=null)L.add(d.getData());
   if(photo!=null&&photo.length()>0){L.clear();L.add(Files.uri(photo));}}
  done(L.isEmpty()?null:L.toArray(new Uri[0]));}
 public void onRequestPermissionsResult(int q,String[] p,int[] g){if(q==ASK_FILE){if(params!=null)choose();}else if(q==ASK_CAM)grant(camOk());}
 public void onBackPressed(){w.evaluateJavascript("!!(window.__back&&__back())",new ValueCallback<String>(){public void onReceiveValue(String v){if(!"true".equals(v))moveTaskToBack(true);}});}
 protected void onSaveInstanceState(Bundle b){super.onSaveInstanceState(b);w.saveState(b);}
 protected void onPause(){super.onPause();w.onPause();CookieManager.getInstance().flush();}
 protected void onResume(){super.onResume();w.onResume();}
 protected void onDestroy(){w.destroy();super.onDestroy();}
 File put(String name,byte[] d)throws IOException{String n=name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]","_");if(n.isEmpty()||n.startsWith("."))n="odo"+n;File f=new File(Files.dir(this),n);FileOutputStream o=new FileOutputStream(f);try{o.write(d);}finally{o.close();}return f;}
 void open(Intent i,File f,String mime){Uri u=Files.uri(f);if(Intent.ACTION_VIEW.equals(i.getAction()))i.setDataAndType(u,mime);else i.setType(mime).putExtra(Intent.EXTRA_STREAM,u);i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);i.setClipData(ClipData.newRawUri("",u));startActivity(Intent.createChooser(i,null));}
 class Bridge{
  @JavascriptInterface public void theme(final boolean light){runOnUiThread(new Runnable(){public void run(){int c=light?0xfff1f3f7:0xff262834;Window v=getWindow();v.setStatusBarColor(c);v.setNavigationBarColor(light&&Build.VERSION.SDK_INT<26?0xff262834:c);w.setBackgroundColor(c);
   // темні значки на світлому тлі: 0x2000 рядок стану, 0x10 нижня панель (Android 8+)
   v.getDecorView().setSystemUiVisibility(light?0x2000|(Build.VERSION.SDK_INT>=26?0x10:0):0);}});}
  @JavascriptInterface public void shareText(final String t){runOnUiThread(new Runnable(){public void run(){startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,t),null));}});}
  @JavascriptInterface public void shareFile(final String n,final String m,final String d){runOnUiThread(new Runnable(){public void run(){try{open(new Intent(Intent.ACTION_SEND),put(n,Base64.decode(d,0)),m);}catch(Exception e){say("Не вдалося поширити","Couldn’t share");}}});}
  // подію календаря одразу відкриваємо, решту кладемо в «Завантаження»
  @JavascriptInterface public void save(final String n,final String m,final String d){runOnUiThread(new Runnable(){public void run(){try{byte[] b=Base64.decode(d,0);String t=m.split(";")[0];
   if("text/calendar".equals(t)){open(new Intent(Intent.ACTION_VIEW),put(n,b),t);return;}
   if(Build.VERSION.SDK_INT<29){open(new Intent(Intent.ACTION_VIEW),put(n,b),t);return;}
   ContentValues v=new ContentValues();v.put("_display_name",n);v.put("mime_type",t);v.put("relative_path","Download/Odo");
   Uri u=getContentResolver().insert(Uri.parse("content://media/external/downloads"),v);OutputStream o=getContentResolver().openOutputStream(u);try{o.write(b);}finally{o.close();}
   say("Збережено в «Завантаження», папка Odo","Saved to Downloads, folder Odo");}catch(Exception e){say("Не вдалося зберегти файл","Couldn’t save the file");}}});}
 }
}
