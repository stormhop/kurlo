//go:build linux && cgo && (production || dev)

#include <gtk/gtk.h>

static gboolean applyWindowIcon(gpointer icon) {
    gtk_window_set_default_icon(icon);
    GList *windows = gtk_window_list_toplevels();
    for (GList *item = windows; item; item = item->next) {
        GtkWindow *window = GTK_WINDOW(item->data);
        if (gtk_window_get_window_type(window) == GTK_WINDOW_TOPLEVEL && !GTK_IS_DIALOG(window)) {
            gtk_window_set_icon(window, icon);
        }
    }
    g_list_free(windows);
    return G_SOURCE_REMOVE;
}

int kurloSetWindowIcon(const void *data, size_t length) {
    GdkPixbufLoader *loader = gdk_pixbuf_loader_new();
    gdk_pixbuf_loader_set_size(loader, 128, 128);
    gboolean ok = gdk_pixbuf_loader_write(loader, data, length, NULL);
    gboolean closed = gdk_pixbuf_loader_close(loader, NULL);
    GdkPixbuf *icon = ok && closed ? gdk_pixbuf_loader_get_pixbuf(loader) : NULL;
    if (icon) {
        g_idle_add_full(G_PRIORITY_DEFAULT, applyWindowIcon, g_object_ref(icon), g_object_unref);
    }
    g_object_unref(loader);
    return icon != NULL;
}
