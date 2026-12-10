package com.hieule.slidequangcaotv

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Unit tests for AssetHttpServer's pure helpers (MIME types, path safety).
 * Run: ./gradlew testDebugUnitTest
 */
class AssetHttpServerTest {

    @Test
    fun mimeTypes() {
        assertEquals("text/html; charset=utf-8", AssetHttpServer.mimeTypeFor("index.html"))
        assertEquals("text/html; charset=utf-8", AssetHttpServer.mimeTypeFor("a.htm"))
        assertEquals("text/css; charset=utf-8", AssetHttpServer.mimeTypeFor("css/style.css"))
        assertEquals("text/javascript; charset=utf-8", AssetHttpServer.mimeTypeFor("js/app.js"))
        assertEquals("application/json; charset=utf-8", AssetHttpServer.mimeTypeFor("data.json"))
        assertEquals("image/png", AssetHttpServer.mimeTypeFor("icon.png"))
        assertEquals("image/jpeg", AssetHttpServer.mimeTypeFor("photo.JPG"))
        assertEquals("application/octet-stream", AssetHttpServer.mimeTypeFor("file.bin"))
        assertEquals("application/octet-stream", AssetHttpServer.mimeTypeFor("noext"))
    }

    @Test
    fun rootMapsToIndex() {
        assertEquals("www/index.html", AssetHttpServer.normalizePath("/"))
        assertEquals("www/index.html", AssetHttpServer.normalizePath(""))
    }

    @Test
    fun normalPathsStayUnderRoot() {
        assertEquals("www/css/style.css", AssetHttpServer.normalizePath("/css/style.css"))
        assertEquals("www/js/app.js", AssetHttpServer.normalizePath("/js/app.js"))
        assertEquals("www/index.html", AssetHttpServer.normalizePath("/index.html?x=1"))
        assertEquals("www/a/b", AssetHttpServer.normalizePath("/a//b"))
        assertEquals("www/a/b", AssetHttpServer.normalizePath("/a/./b"))
    }

    @Test
    fun traversalAttemptsAreRejected() {
        assertNull(AssetHttpServer.normalizePath("/../etc/passwd"))
        assertNull(AssetHttpServer.normalizePath("/a/../../b"))
        assertNull(AssetHttpServer.normalizePath("/.."))
        assertNull(AssetHttpServer.normalizePath("css/style.css")) // no leading slash
        // Encoded ".." is never decoded, so it stays a literal (nonexistent)
        // segment and serves a 404 — it cannot escape the root.
        assertEquals(
            "www/a/%2e%2e/b",
            AssetHttpServer.normalizePath("/a/%2e%2e/b")
        )
    }
}
