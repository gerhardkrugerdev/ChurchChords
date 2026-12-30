package com.churchchords.app;

import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothServerSocket;
import android.bluetooth.BluetoothSocket;
import android.bluetooth.le.AdvertiseCallback;
import android.bluetooth.le.AdvertiseData;
import android.bluetooth.le.AdvertiseSettings;
import android.bluetooth.le.BluetoothLeAdvertiser;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.os.ParcelUuid;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * A band session over Bluetooth Low Energy, without pairing or a network. The leader advertises and
 * accepts L2CAP connections; members find the advertisement and connect. Messages go from the leader
 * to the members only, each as a length followed by UTF-8 text. The page decides what they mean.
 */
final class Session {
    interface Listener {
        void event(JSONObject event);
    }

    private static final ParcelUuid SERVICE = ParcelUuid.fromString("8b0f3a52-6c1d-4f0e-9a57-2d4c9e1b7a30");
    private static final int MAKER = 0xFFFF; // the id set aside for no particular manufacturer
    private static final int LIMIT = 5_000_000;
    private static final int MOST = 7;

    private final BluetoothAdapter adapter;
    private final Listener listener;
    private final List<Member> members = new CopyOnWriteArrayList<>();
    private final Map<String, BluetoothDevice> seen = new HashMap<>();
    private BluetoothServerSocket server;
    private BluetoothSocket leader;
    private BluetoothLeAdvertiser advertiser;
    private AdvertiseCallback advertising;
    private BluetoothLeScanner scanner;
    private ScanCallback scanning;
    private byte[] notice; // the leader's port and name, as advertised
    private volatile int turn; // stop() moves on, so threads of an earlier session stay quiet

    Session(BluetoothAdapter adapter, Listener listener) {
        this.adapter = adapter;
        this.listener = listener;
    }

    synchronized void host(String name) {
        stop();
        final int mine = turn;
        try {
            server = adapter.listenUsingInsecureL2capChannel();
            byte[] label = shorten(name, 24);
            notice = ByteBuffer.allocate(2 + label.length).putShort((short) server.getPsm()).put(label).array();
            advertise(mine, true);
            final BluetoothServerSocket listening = server;
            new Thread(() -> accept(listening, mine)).start();
        } catch (IOException | SecurityException e) {
            fail("Could not start the session.");
        }
    }

    private synchronized void advertise(int mine, boolean first) {
        if (mine != turn) return;
        stopAdvertising();
        advertiser = adapter.getBluetoothLeAdvertiser();
        if (advertiser == null) {
            fail("This device cannot lead a session. Another device can lead it.");
            return;
        }
        advertising = new AdvertiseCallback() {
            @Override
            public void onStartSuccess(AdvertiseSettings settings) {
                if (first && mine == turn) tell("hosting");
            }

            @Override
            public void onStartFailure(int code) {
                if (mine == turn) fail("Bluetooth would not announce the session (" + code + ").");
            }
        };
        advertiser.startAdvertising(
                new AdvertiseSettings.Builder()
                        .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
                        .setConnectable(true).setTimeout(0).build(),
                new AdvertiseData.Builder().addServiceUuid(SERVICE).build(),
                new AdvertiseData.Builder().addManufacturerData(MAKER, notice).build(),
                advertising);
    }

    private void accept(BluetoothServerSocket listening, int mine) {
        try {
            while (mine == turn) {
                BluetoothSocket socket = listening.accept();
                if (members.size() >= MOST) {
                    socket.close();
                    continue;
                }
                Member member = new Member(socket);
                members.add(member);
                new Thread(() -> watch(member, mine)).start();
                count();
                advertise(mine, false); // some devices stop announcing once somebody connects
            }
        } catch (IOException | SecurityException e) {
            if (mine == turn) fail("The session stopped.");
        }
    }

    /** Members send nothing; reading is how we notice that one has gone. */
    private void watch(Member member, int mine) {
        try {
            byte[] ignored = new byte[512];
            while (member.socket.getInputStream().read(ignored) >= 0) {
                // nothing to do
            }
        } catch (IOException e) {
            // gone
        }
        member.close();
        if (members.remove(member) && mine == turn) {
            count();
            advertise(mine, false);
        }
    }

    void send(String text) {
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
        for (Member member : members) member.send(bytes);
    }

    synchronized void scan() {
        stop();
        final int mine = turn;
        try {
            scanner = adapter.getBluetoothLeScanner();
            if (scanner == null) {
                fail("Bluetooth is not ready. Try again.");
                return;
            }
            scanning = new ScanCallback() {
                @Override
                public void onScanResult(int how, ScanResult result) {
                    if (mine == turn) found(result);
                }

                @Override
                public void onScanFailed(int code) {
                    if (mine == turn) fail("Could not look for sessions (" + code + ").");
                }
            };
            scanner.startScan(
                    Collections.singletonList(new ScanFilter.Builder().setServiceUuid(SERVICE).build()),
                    new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(),
                    scanning);
        } catch (SecurityException e) {
            fail("Bluetooth is not allowed for this app.");
        }
    }

    private synchronized void found(ScanResult result) {
        if (result.getScanRecord() == null) return;
        byte[] data = result.getScanRecord().getManufacturerSpecificData(MAKER);
        if (data == null || data.length < 2) return;
        String address = result.getDevice().getAddress();
        // the device as scanned also knows what kind of address it is, which connecting needs
        seen.put(address, result.getDevice());
        try {
            listener.event(new JSONObject().put("type", "found").put("address", address)
                    .put("port", ByteBuffer.wrap(data).getShort() & 0xFFFF)
                    .put("name", new String(Arrays.copyOfRange(data, 2, data.length), StandardCharsets.UTF_8)));
        } catch (JSONException e) {
            // cannot happen with these values
        }
    }

    synchronized void join(String address, int port) {
        BluetoothDevice device = seen.get(address);
        stop();
        final int mine = turn;
        if (device == null) {
            tell("lost");
            return;
        }
        try {
            final BluetoothSocket socket = device.createInsecureL2capChannel(port);
            leader = socket;
            new Thread(() -> listen(socket, mine)).start();
        } catch (IOException | SecurityException e) {
            tell("lost");
        }
    }

    private void listen(BluetoothSocket socket, int mine) {
        try {
            socket.connect();
            if (mine == turn) tell("joined");
            DataInputStream in = new DataInputStream(new BufferedInputStream(socket.getInputStream(), 65536));
            while (mine == turn) {
                int length = in.readInt();
                if (length < 0 || length > LIMIT) break;
                byte[] bytes = new byte[length];
                in.readFully(bytes);
                if (mine == turn) {
                    listener.event(new JSONObject().put("type", "data").put("text", new String(bytes, StandardCharsets.UTF_8)));
                }
            }
        } catch (IOException | SecurityException | JSONException e) {
            // reported below
        }
        close(socket);
        if (mine == turn) tell("lost");
    }

    synchronized void stop() {
        turn++;
        try {
            stopAdvertising();
            if (scanning != null) scanner.stopScan(scanning);
        } catch (SecurityException | IllegalStateException e) {
            // Bluetooth was switched off or disallowed; nothing is left running
        }
        scanning = null;
        close(server);
        server = null;
        close(leader);
        leader = null;
        for (Member member : members) member.finish(); // lets a last message out first
        members.clear();
    }

    private void stopAdvertising() {
        if (advertising != null && advertiser != null) advertiser.stopAdvertising(advertising);
        advertising = null;
    }

    private void count() {
        try {
            listener.event(new JSONObject().put("type", "members").put("count", members.size()));
        } catch (JSONException e) {
            // cannot happen with these values
        }
    }

    private void tell(String type) {
        try {
            listener.event(new JSONObject().put("type", type));
        } catch (JSONException e) {
            // cannot happen with these values
        }
    }

    private void fail(String why) {
        stop();
        try {
            listener.event(new JSONObject().put("type", "error").put("text", why));
        } catch (JSONException e) {
            // cannot happen with these values
        }
    }

    private static byte[] shorten(String name, int bytes) {
        String text = name;
        while (text.getBytes(StandardCharsets.UTF_8).length > bytes) {
            text = text.substring(0, text.offsetByCodePoints(text.length(), -1));
        }
        return text.getBytes(StandardCharsets.UTF_8);
    }

    private static void close(AutoCloseable thing) {
        try {
            if (thing != null) thing.close();
        } catch (Exception e) {
            // already closed
        }
    }

    /** One connected band member. Writing happens off the main thread, in order. */
    private static final class Member {
        final BluetoothSocket socket;
        private final ExecutorService writer = Executors.newSingleThreadExecutor();

        Member(BluetoothSocket socket) {
            this.socket = socket;
        }

        void send(byte[] bytes) {
            if (writer.isShutdown()) return;
            writer.execute(() -> {
                try {
                    DataOutputStream out = new DataOutputStream(socket.getOutputStream());
                    out.writeInt(bytes.length);
                    out.write(bytes);
                    out.flush();
                } catch (IOException e) {
                    Session.close(socket); // watch() then removes this member
                }
            });
        }

        void finish() {
            writer.shutdown();
            new Thread(() -> {
                try {
                    writer.awaitTermination(1, TimeUnit.SECONDS);
                    Thread.sleep(200);
                } catch (InterruptedException e) {
                    // close now
                }
                Session.close(socket);
            }).start();
        }

        void close() {
            writer.shutdown();
            Session.close(socket);
        }
    }
}
