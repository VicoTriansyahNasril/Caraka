package id.caraka.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.MediaStore.MediaColumns;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;

@CapacitorPlugin(name = "Perangkat")
public class PerangkatPlugin extends Plugin {

    /** Menyalin isi cache/bagikan ke Download/Caraka tanpa izin penyimpanan. Lembar berbagi Android tidak punya pilihan ini. */
    @PluginMethod
    public void save(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            call.unavailable("Butuh Android 10");
            return;
        }
        File[] files = new File(getContext().getCacheDir(), "bagikan").listFiles();
        ContentResolver resolver = getContext().getContentResolver();
        List<Uri> saved = new ArrayList<>();
        try {
            if (files == null) throw new IOException("Folder hasil kosong");
            for (File file : files) {
                String type = Files.probeContentType(file.toPath());
                ContentValues values = new ContentValues();
                values.put(MediaColumns.DISPLAY_NAME, file.getName());
                values.put(MediaColumns.MIME_TYPE, type != null ? type : "application/octet-stream");
                values.put(MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Caraka");
                values.put(MediaColumns.IS_PENDING, 1);
                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new IOException("MediaStore menolak file");
                saved.add(uri);
                try (OutputStream out = resolver.openOutputStream(uri)) {
                    Files.copy(file.toPath(), out);
                }
                values.clear();
                values.put(MediaColumns.IS_PENDING, 0);
                resolver.update(uri, values, null, null);
            }
            call.resolve();
        } catch (Exception e) {
            for (Uri uri : saved) resolver.delete(uri, null, null);
            call.reject(e.getMessage(), e);
        }
    }

    /** WebView di bawah versi 140 tidak sampai ke tepi layar, jadi warna di balik status bar diatur di sini. */
    @PluginMethod
    public void setBackground(PluginCall call) {
        int color = Color.parseColor(call.getString("color"));
        getActivity().runOnUiThread(() -> {
            getActivity().getWindow().getDecorView().setBackgroundColor(color);
            call.resolve();
        });
    }
}
