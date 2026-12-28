package ua.odo.app;
import android.content.*;import android.database.*;import android.net.Uri;import android.os.ParcelFileDescriptor;import android.provider.OpenableColumns;import android.webkit.MimeTypeMap;
import java.io.*;
/** Віддає іншим додаткам лише файли з cache/out, і лише за тимчасовим дозволом. */
public class Files extends ContentProvider{
 static File dir(Context c){File d=new File(c.getCacheDir(),"out");d.mkdirs();return d;}
 static Uri uri(File f){return new Uri.Builder().scheme("content").authority("ua.odo.app.files").appendPath(f.getName()).build();}
 private File file(Uri u)throws FileNotFoundException{String n=u.getLastPathSegment();if(n==null||n.contains("/")||n.equals("..")||n.equals("."))throw new FileNotFoundException();return new File(dir(getContext()),n);}
 public boolean onCreate(){return true;}
 public ParcelFileDescriptor openFile(Uri u,String mode)throws FileNotFoundException{return ParcelFileDescriptor.open(file(u),ParcelFileDescriptor.parseMode(mode));}
 public String getType(Uri u){String n=String.valueOf(u.getLastPathSegment());if(n.endsWith(".ics"))return "text/calendar";String t=MimeTypeMap.getSingleton().getMimeTypeFromExtension(n.substring(n.lastIndexOf('.')+1).toLowerCase());return t==null?"application/octet-stream":t;}
 public Cursor query(Uri u,String[] p,String s,String[] a,String o){if(p==null)p=new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE};MatrixCursor c=new MatrixCursor(p);
  try{File f=file(u);Object[] r=new Object[p.length];for(int i=0;i<p.length;i++)r[i]=OpenableColumns.DISPLAY_NAME.equals(p[i])?f.getName():OpenableColumns.SIZE.equals(p[i])?(Object)f.length():null;c.addRow(r);}catch(FileNotFoundException e){}return c;}
 public Uri insert(Uri u,ContentValues v){return null;}public int delete(Uri u,String s,String[] a){return 0;}public int update(Uri u,ContentValues v,String s,String[] a){return 0;}
}
