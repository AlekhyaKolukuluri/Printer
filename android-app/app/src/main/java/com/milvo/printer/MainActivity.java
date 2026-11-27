package com.milvo.printer;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final int REQUEST_BLUETOOTH_CONNECT = 101;
    private static final int REQUEST_IMAGE = 102;
    private static final UUID SERIAL_PORT_PROFILE = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private static final int LABEL_DPI = 203;
    private static final int RFCOMM_WRITE_SIZE = 512;
    private static final long MAX_LABEL_PIXELS = 10_000_000L;

    private final ExecutorService printerExecutor = Executors.newSingleThreadExecutor();
    private final Object printerLock = new Object();
    private WebView webView;
    private BluetoothAdapter bluetoothAdapter;
    private BluetoothSocket printerSocket;
    private boolean printInProgress;
    private boolean connectPermissionPending;
    private ValueCallback<Uri[]> imageChooserCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        BluetoothManager bluetoothManager = getSystemService(BluetoothManager.class);
        bluetoothAdapter = bluetoothManager == null ? null : bluetoothManager.getAdapter();

        webView = new WebView(this);
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setAllowFileAccess(true);
        webView.getSettings().setAllowContentAccess(true);
        webView.getSettings().setAllowFileAccessFromFileURLs(false);
        webView.getSettings().setAllowUniversalAccessFromFileURLs(false);
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                return !"file".equals(uri.getScheme())
                        || uri.getPath() == null
                        || !uri.getPath().startsWith("/android_asset/");
            }
        });
        webView.setWebChromeClient(new PrinterWebChromeClient());
        webView.addJavascriptInterface(new PrinterBridge(), "MilvoPrinter");
        setContentView(webView);
        webView.loadUrl("file:///android_asset/index.html");
    }

    @Override
    protected void onDestroy() {
        closePrinterSocket();
        printerExecutor.shutdownNow();
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_IMAGE && imageChooserCallback != null) {
            Uri[] result = resultCode == RESULT_OK && data != null && data.getData() != null
                    ? new Uri[]{data.getData()}
                    : null;
            imageChooserCallback.onReceiveValue(result);
            imageChooserCallback = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_BLUETOOTH_CONNECT && connectPermissionPending) {
            connectPermissionPending = false;
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                showPairedPrinters();
            } else {
                reportPrinterStatus(false, "", "Bluetooth permission is required to connect to the paired printer.");
            }
        }
    }

    private boolean hasBluetoothConnectPermission() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S
                || checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
    }

    private void beginPrinterSelection() {
        if (bluetoothAdapter == null) {
            reportPrinterStatus(false, "", "This Android device does not provide Bluetooth.");
            return;
        }
        if (!hasBluetoothConnectPermission()) {
            connectPermissionPending = true;
            requestPermissions(new String[]{Manifest.permission.BLUETOOTH_CONNECT}, REQUEST_BLUETOOTH_CONNECT);
            return;
        }
        showPairedPrinters();
    }

    private void showPairedPrinters() {
        if (bluetoothAdapter == null || !hasBluetoothConnectPermission()) {
            reportPrinterStatus(false, "", "Bluetooth permission is required to list paired devices.");
            return;
        }
        if (!bluetoothAdapter.isEnabled()) {
            reportPrinterStatus(false, "", "Turn on Bluetooth in Android settings, then connect again.");
            return;
        }

        Set<BluetoothDevice> pairedDevices = bluetoothAdapter.getBondedDevices();
        if (pairedDevices == null || pairedDevices.isEmpty()) {
            reportPrinterStatus(false, "", "Pair the S1 in Android Bluetooth settings first, then connect here.");
            return;
        }

        List<BluetoothDevice> devices = new ArrayList<>(pairedDevices);
        String[] labels = new String[devices.size()];
        for (int i = 0; i < devices.size(); i++) {
            BluetoothDevice device = devices.get(i);
            String name = device.getName();
            labels[i] = name == null || name.trim().isEmpty() ? "Paired Bluetooth printer" : name;
        }

        new AlertDialog.Builder(this)
                .setTitle("Choose the paired printer")
                .setItems(labels, (dialog, index) -> connectToDevice(devices.get(index), labels[index]))
                .setNegativeButton("Cancel", null)
                .show();
    }

    private void connectToDevice(BluetoothDevice device, String name) {
        reportPrinterStatus(false, name, "Connecting to " + name + " over Bluetooth Classic RFCOMM…");
        printerExecutor.execute(() -> {
            closePrinterSocket();
            BluetoothSocket candidate = null;
            try {
                candidate = device.createRfcommSocketToServiceRecord(SERIAL_PORT_PROFILE);
                candidate.connect();
                synchronized (printerLock) {
                    printerSocket = candidate;
                }
                reportPrinterStatus(true, name, "Connected to " + name + " over Bluetooth Classic RFCOMM.");
            } catch (IOException | SecurityException error) {
                closeQuietly(candidate);
                reportPrinterStatus(false, name, "Could not connect to " + name + ": " + safeMessage(error));
            }
        });
    }

    private void closePrinterSocket() {
        BluetoothSocket socket;
        synchronized (printerLock) {
            socket = printerSocket;
            printerSocket = null;
        }
        closeQuietly(socket);
    }

    private static void closeQuietly(BluetoothSocket socket) {
        if (socket == null) return;
        try {
            socket.close();
        } catch (IOException ignored) {
        }
    }

    private void reportPrinterStatus(boolean connected, String name, String message) {
        String safeName = org.json.JSONObject.quote(name == null ? "" : name);
        String safeMessage = org.json.JSONObject.quote(message == null ? "" : message);
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "window.onNativePrinterStatus && window.onNativePrinterStatus("
                                + connected + "," + safeName + "," + safeMessage + ")",
                        null);
            }
        });
    }

    private void reportPrintResult(boolean success, String message) {
        String safeMessage = org.json.JSONObject.quote(message);
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "window.onNativePrintResult && window.onNativePrintResult("
                                + success + "," + safeMessage + ")",
                        null);
            }
        });
    }

    private byte[] createTsplBitmapJob(byte[] pngData, int copies, double labelWidthMm, double labelHeightMm) throws IOException {
        if (!Double.isFinite(labelWidthMm) || labelWidthMm < 25 || labelWidthMm > 112
                || !Double.isFinite(labelHeightMm) || labelHeightMm <= 0) {
            throw new IOException("The selected label dimensions are outside the printer's supported range.");
        }
        int labelWidthDots = (int) Math.round(labelWidthMm / 25.4 * LABEL_DPI);
        int labelHeightDots = (int) Math.round(labelHeightMm / 25.4 * LABEL_DPI);
        if (labelWidthDots < 1 || labelHeightDots < 1
                || labelWidthDots > 32767 || labelHeightDots > 32767
                || (long) labelWidthDots * labelHeightDots > MAX_LABEL_PIXELS) {
            throw new IOException("The selected label is too large to render safely.");
        }
        Bitmap decoded = BitmapFactory.decodeByteArray(pngData, 0, pngData.length);
        if (decoded == null) throw new IOException("The label preview image could not be decoded.");

        Bitmap scaled = Bitmap.createBitmap(labelWidthDots, labelHeightDots, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(scaled);
        canvas.drawColor(Color.WHITE);
        canvas.drawBitmap(decoded, null,
                new android.graphics.Rect(0, 0, labelWidthDots, labelHeightDots), null);
        if (decoded != scaled) decoded.recycle();

        int rowBytes = (labelWidthDots + 7) / 8;
        byte[] raster = new byte[rowBytes * labelHeightDots];
        int[] pixels = new int[labelWidthDots];
        for (int y = 0; y < labelHeightDots; y++) {
            scaled.getPixels(pixels, 0, labelWidthDots, 0, y, labelWidthDots, 1);
            int rowOffset = y * rowBytes;
            for (int x = 0; x < labelWidthDots; x++) {
                int color = pixels[x];
                int luminance = (Color.red(color) * 299 + Color.green(color) * 587 + Color.blue(color) * 114) / 1000;
                if (luminance >= 160) {
                    raster[rowOffset + (x / 8)] |= (byte) (0x80 >>> (x % 8));
                }
            }
        }
        scaled.recycle();

        ByteArrayOutputStream job = new ByteArrayOutputStream(raster.length + labelHeightDots * 2);
        String header = "SIZE " + labelWidthMm + " mm," + labelHeightMm + " mm\r\n"
                + "GAP 2 mm,0 mm\r\n"
                + "CLS\r\n"
                + "SET CUTTER OFF\r\n";
        job.write(header.getBytes(StandardCharsets.US_ASCII));
        for (int firstRow = 0; firstRow < labelHeightDots; firstRow += 30) {
            int rows = Math.min(30, labelHeightDots - firstRow);
            String bitmapCommand = "BITMAP 0," + firstRow + "," + rowBytes + "," + rows + ",0,";
            job.write(bitmapCommand.getBytes(StandardCharsets.US_ASCII));
            int start = firstRow * rowBytes;
            job.write(raster, start, rows * rowBytes);
            job.write("\r\n".getBytes(StandardCharsets.US_ASCII));
        }
        job.write(("\r\nPRINT 1," + copies + "\r\n").getBytes(StandardCharsets.US_ASCII));
        return job.toByteArray();
    }

    private static String safeMessage(Exception error) {
        String message = error.getMessage();
        return message == null || message.trim().isEmpty() ? error.getClass().getSimpleName() : message;
    }

    private final class PrinterBridge {
        @JavascriptInterface
        public boolean isConnected() {
            synchronized (printerLock) {
                return printerSocket != null && printerSocket.isConnected();
            }
        }

        @JavascriptInterface
        public void connect() {
            runOnUiThread(MainActivity.this::beginPrinterSelection);
        }

        @JavascriptInterface
        public void disconnect() {
            printerExecutor.execute(() -> {
                closePrinterSocket();
                reportPrinterStatus(false, "", "Printer disconnected.");
            });
        }

        @JavascriptInterface
        public boolean printLabel(String base64Png, int copies, double labelWidthMm, double labelHeightMm) {
            if (base64Png == null || copies < 1 || copies > 100
                    || !Double.isFinite(labelWidthMm) || labelWidthMm < 25 || labelWidthMm > 112
                    || !Double.isFinite(labelHeightMm) || labelHeightMm < 1
                    || labelWidthMm / 25.4 * LABEL_DPI > 32767
                    || labelHeightMm / 25.4 * LABEL_DPI > 32767
                    || labelWidthMm / 25.4 * LABEL_DPI * (labelHeightMm / 25.4 * LABEL_DPI) > MAX_LABEL_PIXELS) return false;
            synchronized (printerLock) {
                if (printInProgress || printerSocket == null || !printerSocket.isConnected()) return false;
                printInProgress = true;
            }
            printerExecutor.execute(() -> {
                try {
                    byte[] pngData = android.util.Base64.decode(base64Png, android.util.Base64.DEFAULT);
                    byte[] job = createTsplBitmapJob(pngData, copies, labelWidthMm, labelHeightMm);
                    BluetoothSocket socket;
                    synchronized (printerLock) {
                        socket = printerSocket;
                    }
                    if (socket == null || !socket.isConnected()) {
                        throw new IOException("The printer disconnected before the job was sent.");
                    }
                    OutputStream output = socket.getOutputStream();
                    for (int offset = 0; offset < job.length; offset += RFCOMM_WRITE_SIZE) {
                        int count = Math.min(RFCOMM_WRITE_SIZE, job.length - offset);
                        output.write(job, offset, count);
                    }
                    output.flush();
                    reportPrintResult(true, "The RFCOMM print job was sent. Check the physical labels before sending another job.");
                } catch (Exception error) {
                    reportPrintResult(false, "Print failed: " + safeMessage(error));
                } finally {
                    synchronized (printerLock) {
                        printInProgress = false;
                    }
                }
            });
            return true;
        }
    }

    private final class PrinterWebChromeClient extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> filePathCallback,
                                         FileChooserParams fileChooserParams) {
            if (imageChooserCallback != null) imageChooserCallback.onReceiveValue(null);
            imageChooserCallback = filePathCallback;
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("image/*");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            try {
                startActivityForResult(intent, REQUEST_IMAGE);
                return true;
            } catch (Exception error) {
                imageChooserCallback = null;
                filePathCallback.onReceiveValue(null);
                reportPrinterStatus(false, "", "Could not open the image picker: " + safeMessage(error));
                return false;
            }
        }
    }
}
