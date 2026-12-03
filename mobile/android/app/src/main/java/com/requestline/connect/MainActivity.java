package com.requestline.connect;
import android.app.Activity;import android.appwidget.AppWidgetManager;import android.content.ComponentName;import android.content.Intent;import android.graphics.Color;import android.net.Uri;import android.os.Bundle;import android.widget.*;import android.view.ViewGroup;
public class MainActivity extends Activity {
 @Override public void onCreate(Bundle b){super.onCreate(b);LinearLayout l=new LinearLayout(this);l.setOrientation(1);l.setPadding(32,48,32,32);l.setBackgroundColor(Color.rgb(28,13,40));
 TextView title=new TextView(this);title.setText("REQUESTLINE CONNECT");title.setTextSize(25);title.setTextColor(Color.WHITE);l.addView(title);
 TextView instructions=new TextView(this);instructions.setText("Enter your existing public DJ username. No new account needed. Then add the REQUESTLINE widget from your launcher.");instructions.setTextColor(Color.WHITE);l.addView(instructions);
 EditText field=new EditText(this);field.setSingleLine();field.setHint("DJ username");field.setText(ConnectWidget.handle(this));field.setTextColor(Color.WHITE);field.setHintTextColor(0xffc9a8d9);l.addView(field);
 TextView status=new TextView(this);status.setTextColor(Color.WHITE);Button save=new Button(this);save.setText("Connect my DJ card");l.addView(save);l.addView(status);
 save.setOnClickListener(v->{String h=field.getText().toString().trim().toLowerCase(java.util.Locale.ROOT).replaceFirst("^@","");if(!h.matches("[a-z0-9-]{3,35}")){status.setText("Enter a valid REQUESTLINE username.");return;}ConnectWidget.setHandle(this,h);status.setText("Saved. Add the widget to your home screen, or reopen it to refresh.");Intent update=new Intent(this,ConnectWidget.class).setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);update.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS,AppWidgetManager.getInstance(this).getAppWidgetIds(new ComponentName(this,ConnectWidget.class)));sendBroadcast(update);});
 Button open=new Button(this);open.setText("Open REQUESTLINE");open.setOnClickListener(v->startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(ConnectWidget.BASE+"/?view=dj"))));l.addView(open);setContentView(l);}
}
