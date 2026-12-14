#import <AppKit/AppKit.h>

int kurloSetAppIcon(const void *bytes, size_t length, const char *path, int startup) {
    @autoreleasepool {
        NSImage *image = nil;
        if (length) {
            NSData *data = [NSData dataWithBytes:bytes length:length];
            image = [[[NSImage alloc] initWithData:data] autorelease];
            if (!image) return -1;
        }
        BOOL saved = YES;
        if (path[0]) {
            NSString *bundle = [NSString stringWithUTF8String:path];
            NSString *customIcon = [bundle stringByAppendingPathComponent:@"Icon\r"];
            if (!startup || ![[NSFileManager defaultManager] fileExistsAtPath:customIcon]) {
                saved = [[NSWorkspace sharedWorkspace] setIcon:image forFile:bundle options:0];
            }
        }
        dispatch_async(dispatch_get_main_queue(), ^{
            [NSApp setApplicationIconImage:image];
        });
        return saved;
    }
}
