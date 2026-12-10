package com.hieule.slidequangcaotv

import android.content.Context
import android.util.Log
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * A tiny HTTP server that serves the app's web files (assets/www) on
 * http://127.0.0.1 so the WebView loads them from a real http origin.
 *
 * Why not file:///android_asset/? Pages loaded from file:// have a null
 * origin, and fetch() of the remote image list plus relative asset paths
 * behave inconsistently across WebView versions from a null origin.
 * Served from localhost the origin is http://127.0.0.1:<port>, which
 * behaves like a normal web page.
 *
 * The server only listens on the loopback interface and only serves files
 * under assets/www; anything else gets 404. It is deliberately minimal:
 * GET/HEAD, no range requests, no directory listings.
 */
class AssetHttpServer(
    private val context: Context,
    private val assetRoot: String = "www"
) {
    companion object {
        private const val TAG = "AssetHttpServer"

        /** Maps a file extension to its Content-Type (unit-testable). */
        fun mimeTypeFor(path: String): String = when (
            path.substringAfterLast('.', "").lowercase()
        ) {
            "html", "htm" -> "text/html; charset=utf-8"
            "css" -> "text/css; charset=utf-8"
            "js" -> "text/javascript; charset=utf-8"
            "json" -> "application/json; charset=utf-8"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "gif" -> "image/gif"
            "webp" -> "image/webp"
            "svg" -> "image/svg+xml"
            "ico" -> "image/x-icon"
            else -> "application/octet-stream"
        }

        /**
         * Normalises a request path to an asset path under [assetRoot], or
         * null when the request is invalid or tries to escape the root
         * (unit-testable). "/" and "" map to "index.html".
         */
        fun normalizePath(requestPath: String, assetRoot: String = "www"): String? {
            var path = requestPath.substringBefore('?').substringBefore('#')
            if (path.isEmpty() || path == "/") path = "/index.html"
            if (!path.startsWith("/")) return null
            val parts = ArrayList<String>()
            for (segment in path.split('/')) {
                when (segment) {
                    "", "." -> Unit // skip
                    ".." -> return null // escape attempt
                    else -> parts.add(segment)
                }
            }
            if (parts.isEmpty()) return null
            return assetRoot + "/" + parts.joinToString("/")
        }
    }

    private var serverSocket: ServerSocket? = null
    private val running = AtomicBoolean(false)
    private val executor = Executors.newFixedThreadPool(4)

    /** The port the server is listening on (0 until [start] succeeds). */
    var port: Int = 0
        private set

    /** The base URL the WebView should load, e.g. http://127.0.0.1:51234/. */
    val baseUrl: String
        get() = "http://127.0.0.1:$port/"

    /** Starts listening on an ephemeral loopback port. */
    fun start() {
        if (running.get()) return
        val socket = ServerSocket(0, 50, java.net.InetAddress.getLoopbackAddress())
        serverSocket = socket
        port = socket.localPort
        running.set(true)
        Thread({
            while (running.get()) {
                try {
                    val client = socket.accept()
                    executor.execute { handle(client) }
                } catch (e: Exception) {
                    if (running.get()) Log.w(TAG, "accept failed", e)
                }
            }
        }, "AssetHttpServer-accept").start()
        Log.i(TAG, "serving assets/$assetRoot at $baseUrl")
    }

    fun stop() {
        running.set(false)
        try { serverSocket?.close() } catch (e: Exception) { /* already closed */ }
        executor.shutdownNow()
    }

    private fun handle(client: Socket) {
        try {
            client.use { socket ->
                val reader = BufferedReader(InputStreamReader(socket.getInputStream()))
                val requestLine = reader.readLine() ?: return
                val parts = requestLine.split(' ')
                if (parts.size < 2) return
                val method = parts[0]
                val assetPath = normalizePath(parts[1])
                // Drain request headers.
                while (true) {
                    val line = reader.readLine() ?: break
                    if (line.isEmpty()) break
                }
                val out = socket.getOutputStream()
                if (method != "GET" && method != "HEAD") {
                    out.write("HTTP/1.1 405 Method Not Allowed\r\nContent-Length: 0\r\n\r\n".toByteArray())
                    return
                }
                if (assetPath == null) {
                    out.write("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n".toByteArray())
                    return
                }
                val bytes = try {
                    context.assets.open(assetPath).use { it.readBytes() }
                } catch (e: Exception) {
                    out.write("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n".toByteArray())
                    return
                }
                val headers = "HTTP/1.1 200 OK\r\n" +
                    "Content-Type: ${mimeTypeFor(assetPath)}\r\n" +
                    "Content-Length: ${bytes.size}\r\n" +
                    "Cache-Control: no-cache\r\n" +
                    "Connection: close\r\n\r\n"
                out.write(headers.toByteArray())
                if (method == "GET") out.write(bytes)
                out.flush()
            }
        } catch (e: Exception) {
            Log.w(TAG, "request failed", e)
        }
    }
}
