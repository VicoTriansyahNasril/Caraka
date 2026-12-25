package id.caraka.app;

import android.os.Bundle;
import android.os.Environment;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import java.io.File;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(PerangkatPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Capacitor tidak menghapus foto kamera, padahal isinya bisa dokumen pribadi.
        File[] photos = savedInstanceState == null ? getExternalFilesDir(Environment.DIRECTORY_PICTURES).listFiles() : null;
        if (photos != null) for (File photo : photos) photo.delete();
    }
}
